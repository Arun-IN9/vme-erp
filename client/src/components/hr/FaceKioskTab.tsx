import React, { useState, useRef, useEffect, useMemo } from "react";
import Webcam from "react-webcam";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  MapPin,
  Camera,
  CheckCircle2,
  AlertTriangle,
  LogIn,
  LogOut,
  Loader2,
  Navigation,
  RefreshCw,
  Clock,
  Sparkles,
  ShieldCheck,
  UserCheck,
  CheckCircle,
  XCircle,
  Users,
  Languages,
  CameraOff,
  X,
  Power,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchAllWorkLocations,
  fetchAllFaceRegistrations,
  recordFaceAttendancePunch,
  fetchLatestPunchToday,
  fetchFaceAttendanceLogs,
  getCurrentGPSPosition,
  getAccurateGPSPosition,
  reverseGeocodeCoordinates,
  calculateHaversineDistanceKm,
  parseCoordinates,
  getLocalISOString,
  FaceAttendanceRecord,
  FaceRegistrationRecord,
  WorkLocationItem,
  getFaceProfileEffectiveStatus,
  setPersistentEmployeeCooldown,
  getPersistentEmployeeCooldownRemainingSec,
} from "@/lib/face-attendance-api";
import {
  extractSingleFaceDescriptorStrict,
  extractAlignedFaceDescriptor,
  verifyFaceLivenessStrict,
  findBestFaceMatch,
  loadFaceApiModels,
  detectFaceCountStatus,
  FaceCountStatus,
} from "@/lib/face-recognition";
import { useDatabaseEmployees, getDatabaseEmployee } from "@/lib/db-employees";
import {
  playThankYouAudio,
  triggerCooldownAlert,
} from "@/lib/audio-feedback";
import { SquareEdgeFaceTracker } from "@/components/hr/SquareEdgeFaceTracker";
import { checkEmployeeInactivity } from "@/lib/attendance-inactivity";
import { registerReactivationEvent } from "@/lib/reactivations";

function matchWorkLocation(locations: WorkLocationItem[], locQuery: string): WorkLocationItem | null {
  if (!locQuery || locQuery === "CLEAR_SELECTION") return null;
  const qLow = locQuery.trim().toLowerCase();
  return (
    locations.find((l) => {
      const codeLow = (l.code || "").trim().toLowerCase();
      const nameLow = (l.name || "").trim().toLowerCase();
      if (codeLow === qLow || nameLow === qLow) return true;
      if (
        (qLow.includes("coimbatore") || qLow.includes("kpr")) &&
        (nameLow.includes("coimbatore") || nameLow.includes("kpr") || codeLow.includes("coimbatore") || codeLow.includes("kpr"))
      ) {
        return true;
      }
      return false;
    }) || null
  );
}

export interface FaceKioskTabProps {
  isStandalonePublic?: boolean;
  isESS?: boolean;
  essEmployeeCode?: string;
  essEmployeeName?: string;
}

export function FaceKioskTab({
  isStandalonePublic = false,
  isESS = false,
  essEmployeeCode,
  essEmployeeName,
}: FaceKioskTabProps) {
  const queryClient = useQueryClient();
  const webcamRef = useRef<Webcam>(null);

  const [mounted, setMounted] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(true);

  // ESS Auth Tracking
  const [currentAuthEmpCode, setCurrentAuthEmpCode] = useState<string>(essEmployeeCode || "");
  const [currentAuthEmpName, setCurrentAuthEmpName] = useState<string>(essEmployeeName || "");

  const isESSRef = useRef(isESS);
  useEffect(() => {
    isESSRef.current = isESS;
  }, [isESS]);

  const essEmployeeCodeRef = useRef(essEmployeeCode || currentAuthEmpCode);
  useEffect(() => {
    essEmployeeCodeRef.current = essEmployeeCode || currentAuthEmpCode;
  }, [essEmployeeCode, currentAuthEmpCode]);

  const essEmployeeNameRef = useRef(essEmployeeName || currentAuthEmpName);
  useEffect(() => {
    essEmployeeNameRef.current = essEmployeeName || currentAuthEmpName;
  }, [essEmployeeName, currentAuthEmpName]);

  // Real-time face detection status
  const [faceCountStatus, setFaceCountStatus] = useState<FaceCountStatus>({
    count: 0,
    isSingleFace: false,
    isMultiple: false,
    isAligned: false,
    statusMessage: "Initializing camera...",
  });

  // Location & GPS states (starts empty with placeholder "Select Location")
  const [selectedLocationCode, setSelectedLocationCode] = useState<string>("");
  const [gpsData, setGpsData] = useState<{ latitude: number; longitude: number; accuracy: number } | null>(null);
  const [gpsAddress, setGpsAddress] = useState<string>("");
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Punch Mode: 'AUTO' | 'CHECK_IN' | 'CHECK_OUT'
  const [punchMode, setPunchMode] = useState<"AUTO" | "CHECK_IN" | "CHECK_OUT">("AUTO");

  // Last known transaction for active/latest employee
  const [lastKnownTransaction, setLastKnownTransaction] = useState<{
    employee_code: string;
    employee_name: string;
    punch_type: "CHECK_IN" | "CHECK_OUT";
    punch_time: string;
  } | null>(null);

  // Access toggle state for logged-in user (if access is disabled, camera is locked off)
  const [isAccessDisabledForUser, setIsAccessDisabledForUser] = useState<boolean>(false);
  const [disabledUserName, setDisabledUserName] = useState<string>("");

  // Live detected employee in frame and their punch status from transaction log
  const [detectedEmployeeStatus, setDetectedEmployeeStatus] = useState<{
    employee_code: string;
    employee_name: string;
    lastPunchType?: "CHECK_IN" | "CHECK_OUT" | null;
    lastPunchTime?: string;
    allowedPunchType: "CHECK_IN" | "CHECK_OUT";
  } | null>(null);

  // Recognition Results Overlay
  const [recentPunchResult, setRecentPunchResult] = useState<{
    record: FaceAttendanceRecord;
    type: "CHECK_IN" | "CHECK_OUT";
  } | null>(null);

  const { data: dbEmployeesMap } = useDatabaseEmployees();

  const refreshGPS = async () => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      const pos = await getAccurateGPSPosition(5000);
      setGpsData(pos);
      const addr = await reverseGeocodeCoordinates(pos.latitude, pos.longitude);
      setGpsAddress(addr);
    } catch (err: any) {
      console.warn("GPS refresh error:", err);
      setGpsError(err.message || "Failed to fetch GPS");
    } finally {
      setGpsLoading(false);
    }
  };

  useEffect(() => {
    setMounted(true);
    refreshGPS();
  }, []);

  // Fetch Locations from DB `locations` table & API (Cached for instant load)
  const { data: locationsList = [], isLoading: isLocationsLoading } = useQuery<WorkLocationItem[]>({
    queryKey: ["all_work_locations_db"],
    queryFn: fetchAllWorkLocations,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  // Load registered face profiles
  const { data: registeredProfiles = [] } = useQuery({
    queryKey: ["face_registrations_list"],
    queryFn: fetchAllFaceRegistrations,
    staleTime: 30 * 1000,
  });

  const registeredProfilesRef = useRef(registeredProfiles);
  useEffect(() => {
    registeredProfilesRef.current = registeredProfiles;
  }, [registeredProfiles]);

  // Auto-fetch working location & check biometric access toggle status for logged-in user
  useEffect(() => {
    async function autoFetchUserWorkLocationAndAccess() {
      try {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData?.user) return;
        let empCode = "";
        const email = (userData.user.email || "").toLowerCase();
        if (email.endsWith("@employee.precast.erp")) {
          const prefix = email.split("@")[0].toUpperCase();
          if (prefix !== "EMPLOYEE") empCode = prefix;
        } else if (userData.user.user_metadata?.emp_code) {
          empCode = String(userData.user.user_metadata.emp_code).toUpperCase();
        }

        if (empCode) {
          const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
          const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, "0") : empCode;

          // 1. Fetch location & is_active status from face_registration
          const { data: faceReg } = await (supabase as any)
            .from("face_registration")
            .select("location, is_active, employee_name")
            .or(`employee_code.ilike.${empCode},employee_code.ilike.${unpadded},employee_code.ilike.${padded}`)
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          const overriddenStatus = getFaceProfileEffectiveStatus(empCode);
          const isEffectiveActive = overriddenStatus !== undefined ? overriddenStatus : (faceReg?.is_active !== false);

          if (!isEffectiveActive) {
            setIsAccessDisabledForUser(true);
            setDisabledUserName(faceReg?.employee_name || empCode);
            setIsCameraOn(false); // Force camera off and lock
          } else {
            setIsAccessDisabledForUser(false);
          }

          let targetLocStr = faceReg?.location;

          // 2. Fallback to subcontractor_labour
          if (!targetLocStr) {
            const { data: sub } = await (supabase as any)
              .from("subcontractor_labour")
              .select("working_location, location_id")
              .or(`employee_code.ilike.${empCode},employee_code.ilike.${unpadded},employee_code.ilike.${padded}`)
              .maybeSingle();
            if (sub?.working_location) targetLocStr = sub.working_location;
          }

          // 3. Fallback to vme_staff
          if (!targetLocStr) {
            const { data: staff } = await (supabase as any)
              .from("vme_staff")
              .select("location, location_id")
              .or(`emp_id.ilike.${empCode},emp_id.ilike.${unpadded},emp_id.ilike.${padded}`)
              .maybeSingle();
            if (staff?.location) targetLocStr = staff.location;
          }

          // 4. Fallback to blue_collar_employees
          if (!targetLocStr) {
            const { data: bc } = await (supabase as any)
              .from("blue_collar_employees")
              .select("location, location_id")
              .or(`emp_id.ilike.${empCode},emp_id.ilike.${unpadded},emp_id.ilike.${padded}`)
              .maybeSingle();
            if (bc?.location) targetLocStr = bc.location;
          }

          if (targetLocStr) {
            const matched = matchWorkLocation(locationsList, targetLocStr);
            const resolvedCode = matched?.code || targetLocStr;
            setSelectedLocationCode(resolvedCode);
            selectedLocationCodeRef.current = resolvedCode;
          }
        }
      } catch (err) {
        console.warn("Notice: Auto-fetch kiosk work location & access:", err);
      }
    }
    autoFetchUserWorkLocationAndAccess();

    const handleFaceStatusUpdated = () => {
      autoFetchUserWorkLocationAndAccess();
    };
    window.addEventListener("face_profile_status_updated_event", handleFaceStatusUpdated);
    return () => {
      window.removeEventListener("face_profile_status_updated_event", handleFaceStatusUpdated);
    };
  }, [locationsList, registeredProfiles]);

  // Query latest attendance punch to initialize previous transaction state
  const { data: latestPunchData } = useQuery({
    queryKey: ["latest_face_attendance_punch_init"],
    queryFn: async () => {
      const logs = await fetchFaceAttendanceLogs({
        dateRange: { from: new Date(), to: new Date() },
      });
      return logs && logs.length > 0 ? logs[0] : null;
    },
  });

  // Effective transaction derived without state setter loops
  const effectiveLastTransaction = useMemo(() => {
    if (lastKnownTransaction) return lastKnownTransaction;
    if (latestPunchData) {
      return {
        employee_code: latestPunchData.employee_code,
        employee_name: latestPunchData.employee_name,
        punch_type: latestPunchData.punch_type,
        punch_time: latestPunchData.punch_time || new Date().toISOString(),
      };
    }
    return null;
  }, [lastKnownTransaction, latestPunchData]);

  // Preload face models
  useEffect(() => {
    loadFaceApiModels()
      .then(() => setModelReady(true))
      .catch((err) => console.error("Error loading face models:", err));
  }, []);

  const isScanningRef = useRef(false);
  const lastAlertStateRef = useRef<string>("");
  const cooldownMapRef = useRef<Map<string, number>>(new Map()); // maps employee_code -> expiresAt (epoch ms)
  const recentFaceCountsRef = useRef<number[]>([]);
  const lastOutOfLocationToastTimeRef = useRef<number>(0);
  const lastLocationNotSelectedTimeRef = useRef<number>(0);
  const lastNoCoordinatesTimeRef = useRef<number>(0);
  const lastPunchCooldownToastTimeRef = useRef<number>(0);

  const selectedLocationCodeRef = useRef(selectedLocationCode);
  useEffect(() => {
    selectedLocationCodeRef.current = selectedLocationCode;
    lastAlertStateRef.current = "";
  }, [selectedLocationCode]);

  const locationsListRef = useRef(locationsList);
  useEffect(() => {
    locationsListRef.current = locationsList;
  }, [locationsList]);

  const punchModeRef = useRef(punchMode);
  useEffect(() => {
    punchModeRef.current = punchMode;
  }, [punchMode]);

  const dbEmployeesMapRef = useRef(dbEmployeesMap);
  useEffect(() => {
    dbEmployeesMapRef.current = dbEmployeesMap;
  }, [dbEmployeesMap]);

  const [activeCooldownTimer, setActiveCooldownTimer] = useState<{
    employee_code: string;
    employee_name: string;
    remainingSeconds: number;
  } | null>(null);

  // Selected location object for UI display
  const selectedLocation = useMemo<WorkLocationItem | null>(() => {
    if (!selectedLocationCode || selectedLocationCode === "CLEAR_SELECTION") return null;
    return matchWorkLocation(locationsList, selectedLocationCode);
  }, [locationsList, selectedLocationCode]);

  // Active resolved location name and object for UI display
  const activeDisplayLocationName = useMemo(() => {
    if (detectedEmployeeStatus?.employee_code) {
      const matchedProfile = registeredProfiles.find(
        (p) => p.employee_code.trim().toUpperCase() === detectedEmployeeStatus.employee_code.trim().toUpperCase()
      );
      if (matchedProfile?.location && matchedProfile.location !== "—") return matchedProfile.location;
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, detectedEmployeeStatus.employee_code);
      if (dbEmp?.location && dbEmp.location !== "—") return dbEmp.location;
      if (dbEmp?.working_location && dbEmp.working_location !== "—") return dbEmp.working_location;
    }
    if (selectedLocation?.name) return selectedLocation.name;
    if (selectedLocationCode && selectedLocationCode !== "CLEAR_SELECTION") {
      const matched = matchWorkLocation(locationsList, selectedLocationCode);
      if (matched?.name) return matched.name;
      return selectedLocationCode;
    }
    return "No Locations";
  }, [detectedEmployeeStatus, registeredProfiles, dbEmployeesMap, selectedLocation, selectedLocationCode, locationsList]);

  const activeDisplayLocationObj = useMemo<WorkLocationItem | null>(() => {
    if (activeDisplayLocationName === "No Locations") return null;
    return matchWorkLocation(locationsList, activeDisplayLocationName) || selectedLocation || null;
  }, [locationsList, activeDisplayLocationName, selectedLocation]);

  // Live GPS Distance to active work location
  const locationGeofence = useMemo(() => {
    const loc = activeDisplayLocationObj || selectedLocation;
    if (!loc || !gpsData) return null;
    const coordStr =
      loc.coordinates ||
      (loc.latitude && loc.longitude
        ? `${loc.latitude}, ${loc.longitude}`
        : "");
    const parsed = parseCoordinates(coordStr);
    if (!parsed) return { hasCoords: false, distanceKm: null, isWithinRadius: false };
    const dist = calculateHaversineDistanceKm(
      gpsData.latitude,
      gpsData.longitude,
      parsed.latitude,
      parsed.longitude
    );
    return {
      hasCoords: true,
      distanceKm: dist,
      isWithinRadius: dist <= 1.0,
      targetLat: parsed.latitude,
      targetLon: parsed.longitude,
    };
  }, [activeDisplayLocationObj, selectedLocation, gpsData]);

  // Main Recognition & Punch Trigger (Can be invoked manually or auto-triggered when oval turns green)
  const handleScanAndPunch = async (prematchedProfile?: FaceRegistrationRecord, prematchedMatchScore?: number) => {
    if (isScanningRef.current) return;
    if (isAccessDisabledForUser) {
      triggerCooldownAlert("user_access_disabled", {
        toastMessage: `⚠️ Attendance Access is Disabled for ${disabledUserName || "your profile"}. Please contact HR / Admin.`,
        toastType: "error",
        cooldownMs: 8000,
      });
      return;
    }
    if (!isCameraOn) {
      triggerCooldownAlert("camera_off", {
        toastMessage: "Camera is turned off. Please turn on the camera to scan face.",
        cooldownMs: 10000,
      });
      return;
    }

    const currentLocCode = selectedLocationCodeRef.current;
    const currentLocList = locationsListRef.current;
    let currentSelectedLocation: WorkLocationItem | null = currentLocCode && currentLocCode !== "CLEAR_SELECTION"
      ? matchWorkLocation(currentLocList, currentLocCode) || { code: currentLocCode, name: currentLocCode }
      : null;

    if (!webcamRef.current?.video) {
      triggerCooldownAlert("camera_not_active", {
        toastMessage: "Camera is not active yet.",
        cooldownMs: 10000,
      });
      return;
    }
    const currentProfiles = registeredProfilesRef.current;
    if (!currentProfiles.length) {
      triggerCooldownAlert("no_registered_faces", {
        toastMessage: "No registered faces found. Please register employee faces in Face Registration tab first.",
        cooldownMs: 10000,
      });
      return;
    }

    const currentPunchMode = punchModeRef.current;
    const currentDbEmployeesMap = dbEmployeesMapRef.current;

    try {
      isScanningRef.current = true;
      setIsScanning(true);

      const videoEl = webcamRef.current.video;
      // Strict multi-face verification before allowing ANY attendance punch
      const livenessResult = await verifyFaceLivenessStrict(videoEl);

      if (!livenessResult.isLive || livenessResult.error || livenessResult.faceCount > 1 || !livenessResult.descriptor) {
        const errorMsg = livenessResult.faceCount > 1
          ? `❌ Multiple faces detected (${livenessResult.faceCount} people)! Attendance is strictly blocked. Only 1 person allowed in camera frame.`
          : livenessResult.errorMessage || "Live face verification failed! Please present a real live person.";

        setFaceCountStatus((prev) => ({
          ...prev,
          isMultiple: livenessResult.faceCount > 1,
          isAligned: false,
          statusMessage: errorMsg,
        }));
        setDetectedEmployeeStatus(null);
        triggerCooldownAlert("multi_face_or_liveness_error", {
          toastMessage: errorMsg,
          toastType: "error",
          cooldownMs: 6000,
        });
        return;
      }

      let matchedProfile = prematchedProfile;
      let matchScore = prematchedMatchScore ?? 0.95;

      if (!matchedProfile) {
        // Compare with enrolled profiles (0.38 distance threshold for strict high precision)
        const match = findBestFaceMatch(livenessResult.descriptor, currentProfiles, 0.38);
        if (!match) {
          triggerCooldownAlert("face_not_recognized", {
            toastMessage: "Face not recognized! Please ensure the employee is enrolled in Face Registration.",
            cooldownMs: 10000,
          });
          return;
        }

        matchedProfile = currentProfiles.find(
          (p) => p.employee_code.trim().toUpperCase() === match.employee_code.trim().toUpperCase()
        );
        matchScore = Number((1 - match.distance).toFixed(2));
      }

      if (!matchedProfile) {
        triggerCooldownAlert("matched_profile_not_found", {
          toastMessage: "Matched profile could not be found.",
          cooldownMs: 10000,
        });
        return;
      }

      // If biometric profile access is toggled OFF (Inactive)
      const overriddenStatus = getFaceProfileEffectiveStatus(matchedProfile.employee_code);
      const isEffectiveActive = overriddenStatus !== undefined ? overriddenStatus : (matchedProfile.is_active !== false);
      if (!isEffectiveActive) {
        triggerCooldownAlert(`access_disabled_${matchedProfile.employee_code}`, {
          toastMessage: `⚠️ Attendance Access Disabled for ${matchedProfile.employee_name} (${matchedProfile.employee_code}). Please contact HR / Admin.`,
          toastType: "error",
          cooldownMs: 8000,
        });
        setFaceCountStatus((prev) => ({
          ...prev,
          statusMessage: `❌ Access Disabled for ${matchedProfile.employee_name}`,
        }));
        return;
      }

      // Strict ESS Self-Punch Validation: Prevent Employee B from punching on Employee A's ESS Account
      if (isESSRef.current) {
        const expectedCode = (essEmployeeCodeRef.current || currentAuthEmpCode || "").trim().toUpperCase();
        if (expectedCode) {
          const matchedCode = matchedProfile.employee_code.trim().toUpperCase();
          const unpaddedMatched = !isNaN(Number(matchedCode)) ? String(parseInt(matchedCode, 10)) : matchedCode;
          const unpaddedExpected = !isNaN(Number(expectedCode)) ? String(parseInt(expectedCode, 10)) : expectedCode;

          if (matchedCode !== expectedCode && unpaddedMatched !== unpaddedExpected) {
            const expectedName = essEmployeeNameRef.current || currentAuthEmpName || expectedCode;
            triggerCooldownAlert(`ess_mismatch_${matchedCode}_${expectedCode}`, {
              toastMessage: `❌ Face Mismatch! You are logged in as ${expectedName} (${expectedCode}), but ${matchedProfile.employee_name}'s face was detected. Proxy punching is strictly blocked in ESS.`,
              toastType: "error",
              cooldownMs: 8000,
            });
            setFaceCountStatus((prev) => ({
              ...prev,
              statusMessage: `❌ Identity Mismatch: Detected ${matchedProfile.employee_name} instead of ${expectedName}`,
            }));
            return;
          }
        }
      }

      // Lookup employee's assigned work location (prioritizing biometric profile override, then master tables)
      const dbEmp = currentDbEmployeesMap ? getDatabaseEmployee(currentDbEmployeesMap, matchedProfile.employee_code) : null;
      const assignedBaseLocation =
        (matchedProfile.location && matchedProfile.location !== "—" ? matchedProfile.location : null) ||
        (dbEmp?.location && dbEmp.location !== "—" ? dbEmp.location : null) ||
        (dbEmp?.working_location && dbEmp.working_location !== "—" ? dbEmp.working_location : null) ||
        matchedProfile.employee_category ||
        "Factory";

      // If location is not pre-selected in kiosk dropdown, automatically resolve to worker's assigned location
      const targetLoc: WorkLocationItem = currentSelectedLocation || matchWorkLocation(currentLocList, assignedBaseLocation) || {
        code: assignedBaseLocation,
        name: assignedBaseLocation,
      };

      const code = matchedProfile.employee_code.trim().toUpperCase();
      const persistentRemaining = getPersistentEmployeeCooldownRemainingSec(code);
      if (persistentRemaining > 0) {
        const mins = Math.floor(persistentRemaining / 60);
        const secs = persistentRemaining % 60;
        const timeStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
        triggerCooldownAlert(`punch_cooldown_${code}`, {
          toastMessage: `⏳ ${matchedProfile.employee_name} is in a 2-minute cooling period (${timeStr} remaining).`,
          toastType: "info",
          cooldownMs: 8000,
        });
        return;
      }

      // Ensure GPS is fresh
      let currentGPS = gpsData;
      if (!currentGPS) {
        try {
          currentGPS = await getCurrentGPSPosition();
          setGpsData(currentGPS);
        } catch (e) {
          currentGPS = { latitude: 13.0827, longitude: 80.2707, accuracy: 20 };
        }
      }

      // Geofence Validation: Compare device GPS with Work Location Coordinates (1.0 km max radius)
      const locCoords =
        targetLoc.coordinates ||
        (targetLoc.latitude && targetLoc.longitude
          ? `${targetLoc.latitude}, ${targetLoc.longitude}`
          : "");
      const parsedLoc = parseCoordinates(locCoords);

      if (!parsedLoc) {
        triggerCooldownAlert("no_coordinates", {
          toastMessage: `No GPS coordinates configured for work location "${targetLoc.name}". Attendance cannot be verified.`,
          cooldownMs: 10000,
        });

        setFaceCountStatus((prev) => ({
          ...prev,
          statusMessage: `❌ No coordinates for "${targetLoc.name}"`,
        }));
        return;
      }

      if (parsedLoc && currentGPS) {
        const distanceKm = calculateHaversineDistanceKm(
          currentGPS.latitude,
          currentGPS.longitude,
          parsedLoc.latitude,
          parsedLoc.longitude
        );

        if (distanceKm > 1.0) {
          triggerCooldownAlert("out_of_location", {
            toastMessage: `OUT OF THE WORK LOCATION! You are ${distanceKm.toFixed(2)} km away from "${targetLoc.name}". Maximum allowed distance is 1.0 km.`,
            cooldownMs: 10000,
          });

          setFaceCountStatus((prev) => ({
            ...prev,
            statusMessage: `❌ Out of Location (${distanceKm.toFixed(2)} km away)`,
          }));
          return;
        }
      }

      const screenshot = webcamRef.current.getScreenshot();

      // 3. Inspect previous transaction from the attendance log and determine Check-In vs Check-Out
      const lastPunch = await fetchLatestPunchToday(matchedProfile.employee_code);
      const prevPunchType = lastPunch?.punch_type;

      let finalPunchType: "CHECK_IN" | "CHECK_OUT" = "CHECK_IN";

      if (currentPunchMode === "CHECK_IN") {
        if (prevPunchType === "CHECK_IN") {
          toast.warning(
            `⚠️ ${matchedProfile.employee_name} is already Checked In! Disabling duplicate Check-In and recording Check-Out instead.`,
            { duration: 4500 }
          );
          finalPunchType = "CHECK_OUT";
        } else {
          finalPunchType = "CHECK_IN";
        }
      } else if (currentPunchMode === "CHECK_OUT") {
        if (prevPunchType === "CHECK_OUT" || !prevPunchType) {
          toast.warning(
            `⚠️ ${matchedProfile.employee_name} has not Checked In yet today! Disabling Check-Out and recording Check-In instead.`,
            { duration: 4500 }
          );
          finalPunchType = "CHECK_IN";
        } else {
          finalPunchType = "CHECK_OUT";
        }
      } else {
        // AUTO Mode: automatically alternate based on previous transaction log
        if (prevPunchType === "CHECK_IN") {
          finalPunchType = "CHECK_OUT";
        } else {
          finalPunchType = "CHECK_IN";
        }
      }

      // Determine the logged-in user who recorded this punch
      let loggedInUserPunchBy = `${matchedProfile.employee_name} (${matchedProfile.employee_code}) · Self (Mobile Kiosk)`;
      try {
        const { data: authUser } = await supabase.auth.getUser();
        if (authUser?.user) {
          let userEmpCode = "";
          const userEmail = (authUser.user.email || "").toLowerCase();
          if (userEmail.endsWith("@employee.precast.erp")) {
            userEmpCode = userEmail.split("@")[0].toUpperCase();
          } else if (authUser.user.user_metadata?.emp_code) {
            userEmpCode = String(authUser.user.user_metadata.emp_code).toUpperCase();
          }

          if (userEmpCode && currentDbEmployeesMap) {
            const dbUserEmp = getDatabaseEmployee(currentDbEmployeesMap, userEmpCode);
            if (dbUserEmp?.name) {
              loggedInUserPunchBy = `${dbUserEmp.name} (${userEmpCode})`;
            }
          }

          if (loggedInUserPunchBy === "Self" || loggedInUserPunchBy.includes("Mobile Kiosk")) {
            loggedInUserPunchBy =
              authUser.user.user_metadata?.full_name ||
              authUser.user.user_metadata?.name ||
              (userEmpCode ? `${userEmpCode}` : "") ||
              (userEmail === "admin@precast.erp" ? "Admin" : userEmail.split("@")[0]) ||
              "Self";
          }
        }
      } catch (err) {
        console.warn("Notice: Fetching punch_by user:", err);
      }

      // 4. Save punch into face_attendance table
      const punchRecord: FaceAttendanceRecord = {
        employee_code: matchedProfile.employee_code,
        employee_name: matchedProfile.employee_name,
        employee_category: matchedProfile.employee_category,
        punch_type: finalPunchType,
        punch_time: getLocalISOString(),
        location_code: targetLoc.code,
        location_name: targetLoc.name,
        captured_location: targetLoc.name,
        assigned_location: assignedBaseLocation,
        latitude: currentGPS.latitude,
        longitude: currentGPS.longitude,
        gps_accuracy_meters: currentGPS.accuracy,
        match_score: matchScore,
        snapshot_url: screenshot || undefined,
        punch_by: loggedInUserPunchBy,
      };

      await recordFaceAttendancePunch(punchRecord);

      // Start 2-minute cooling period for this employee in localStorage & memory (120 seconds)
      setPersistentEmployeeCooldown(code, 120);
      const expiresAt = Date.now() + 2 * 60 * 1000;
      cooldownMapRef.current.set(code, expiresAt);
      setActiveCooldownTimer({
        employee_code: matchedProfile.employee_code,
        employee_name: matchedProfile.employee_name,
        remainingSeconds: 120,
      });

      // Store as last known transaction to update UI action availability
      setLastKnownTransaction({
        employee_code: matchedProfile.employee_code,
        employee_name: matchedProfile.employee_name,
        punch_type: finalPunchType,
        punch_time: getLocalISOString(),
      });

      // Check if worker was inactive (>10 days absent) and automatically register reactivation event
      let isWorkerInactive = false;
      try {
        const inactivityCheck = await checkEmployeeInactivity(matchedProfile.employee_code, 10);
        if (inactivityCheck.isInactive) {
          isWorkerInactive = true;
          const cat = matchedProfile.employee_category === "Subcontractor" ? "Subcontractor" : (matchedProfile.employee_category === "Blue Collar" ? "Blue Collar" : "Staff");
          await registerReactivationEvent({
            empCode: matchedProfile.employee_code,
            empName: matchedProfile.employee_name,
            category: cat as any,
            department: targetLoc.name,
            daysInactive: inactivityCheck.daysInactive || 10,
            lastPunchDate: inactivityCheck.lastPunchDate,
            rejoinedPunchTime: punchRecord.punch_time || getLocalISOString(),
            device: `Face Attendance (${targetLoc.name})`,
            snapshotUrl: screenshot || undefined,
            punchSource: "face_kiosk",
          });
          queryClient.invalidateQueries({ queryKey: ["hr_reactivation_requests"] });
        }
      } catch (inactivityErr) {
        console.warn("Notice: Face punch inactivity check:", inactivityErr);
      }

      // Play positive audio confirmation "Thank you!"
      playThankYouAudio();

      // Show success notification & result banner with cooling period notice
      setRecentPunchResult({ record: punchRecord, type: finalPunchType });
      queryClient.invalidateQueries({ queryKey: ["face_attendance_logs"] });

      if (isWorkerInactive) {
        toast.warning(
          `⚠️ ${matchedProfile.employee_name} (${matchedProfile.employee_code}) was Inactive (>10 days absent). Attendance recorded & Reactivation Request auto-submitted for HR Approval!`,
          { duration: 8000 }
        );
      } else {
        toast.success(
          `${finalPunchType === "CHECK_IN" ? "✅ Check-In" : "🚪 Check-Out"} recorded for ${matchedProfile.employee_name} (${matchedProfile.employee_code}) · 2 min cooling period active`
        );
      }

      // Auto clear banner after 7 seconds
      setTimeout(() => {
        setRecentPunchResult((prev) => (prev?.record.employee_code === matchedProfile?.employee_code ? null : prev));
      }, 7000);
    } catch (err: any) {
      console.error("Attendance scan error:", err);
      triggerCooldownAlert("punch_error", {
        toastMessage: err.message || "Failed to process attendance punch.",
        cooldownMs: 10000,
      });
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  };

  const handleScanAndPunchRef = useRef(handleScanAndPunch);
  useEffect(() => {
    handleScanAndPunchRef.current = handleScanAndPunch;
  });

  // Real-time live face count & alignment detection loop + Auto Capture on Green Oval
  useEffect(() => {
    if (!mounted || !modelReady || !isCameraOn || Boolean(recentPunchResult)) {
      setFaceCountStatus((prev) => {
        const msg = !isCameraOn ? "Camera is turned off" : Boolean(recentPunchResult) ? "Attendance Confirmed" : "Starting camera...";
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
      if (!recentPunchResult) {
        setDetectedEmployeeStatus(null);
      }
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
          const currentProfiles = registeredProfilesRef.current;

          // Multi-frame smoothing: push current count and inspect sliding buffer
          recentFaceCountsRef.current = [...recentFaceCountsRef.current.slice(-3), status.count];
          const hasMultiple =
            status.count > 1 ||
            status.isMultiple ||
            (status.boxes && status.boxes.length > 1) ||
            recentFaceCountsRef.current.some((c) => c > 1);

          // If no face in frame, clear detected employee and reset alert state
          if (status.count === 0 && !hasMultiple) {
            lastAlertStateRef.current = "";
            setFaceCountStatus((prev) => {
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
            setDetectedEmployeeStatus(null);
            setActiveCooldownTimer(null);
          } else if (hasMultiple) {
            // MULTI-FACE DETECTION: Hard state flush & block attendance immediately
            setDetectedEmployeeStatus(null);
            setActiveCooldownTimer(null);
            const multiCount = Math.max(status.count, ...recentFaceCountsRef.current, 2);
            setFaceCountStatus({
              ...status,
              count: multiCount,
              isSingleFace: false,
              isMultiple: true,
              isAligned: false,
              statusMessage: `❌ Multiple Faces Detected (${multiCount} People)! Attendance Blocked`,
            });
            const alertKey = `multiple_faces_${multiCount}`;
            if (lastAlertStateRef.current !== alertKey) {
              lastAlertStateRef.current = alertKey;
              triggerCooldownAlert(alertKey, {
                toastMessage: `❌ Multiple faces detected (${multiCount} people)! Attendance is strictly blocked. Only 1 person allowed in camera frame.`,
                toastType: "error",
                cooldownMs: 5000,
              });
            }
          } else if (status.isAligned) {
            if (currentProfiles.length > 0) {
              try {
                const liveDesc = status.descriptor || (await extractAlignedFaceDescriptor(webcamRef.current.video))?.descriptor;
                if (liveDesc) {
                  const match = findBestFaceMatch(liveDesc, currentProfiles, 0.38);
                  if (match) {
                    const matchedProfile = currentProfiles.find(
                      (p) => p.employee_code.trim().toUpperCase() === match.employee_code.trim().toUpperCase()
                    );
                    if (matchedProfile) {
                      // Check if matched profile access is toggled OFF (Inactive)
                      const overriddenStatus = getFaceProfileEffectiveStatus(matchedProfile.employee_code);
                      const isEffectiveActive = overriddenStatus !== undefined ? overriddenStatus : (matchedProfile.is_active !== false);
                      if (!isEffectiveActive) {
                        const alertKey = `access_disabled_${matchedProfile.employee_code}`;
                        setFaceCountStatus((prev) => ({
                          ...status,
                          isAligned: false,
                          statusMessage: `❌ Access Disabled for ${matchedProfile.employee_name}`,
                        }));
                        if (lastAlertStateRef.current !== alertKey) {
                          lastAlertStateRef.current = alertKey;
                          triggerCooldownAlert(alertKey, {
                            toastMessage: `⚠️ Attendance Access Disabled for ${matchedProfile.employee_name} (${matchedProfile.employee_code}). Please contact HR / Admin.`,
                            toastType: "error",
                          });
                        }
                        setDetectedEmployeeStatus(null);
                        return;
                      }

                      // Strict ESS Self-Punch Validation: Prevent Employee B from punching on Employee A's ESS Account
                      if (isESSRef.current) {
                        const expectedCode = (essEmployeeCodeRef.current || currentAuthEmpCode || "").trim().toUpperCase();
                        if (expectedCode) {
                          const matchedCode = matchedProfile.employee_code.trim().toUpperCase();
                          const unpaddedMatched = !isNaN(Number(matchedCode)) ? String(parseInt(matchedCode, 10)) : matchedCode;
                          const unpaddedExpected = !isNaN(Number(expectedCode)) ? String(parseInt(expectedCode, 10)) : expectedCode;

                          if (matchedCode !== expectedCode && unpaddedMatched !== unpaddedExpected) {
                            const expectedName = essEmployeeNameRef.current || currentAuthEmpName || expectedCode;
                            const alertKey = `ess_mismatch_${matchedCode}_${expectedCode}`;
                            setFaceCountStatus((prev) => ({
                              ...status,
                              isAligned: false,
                              statusMessage: `❌ Mismatch: Detected ${matchedProfile.employee_name} (Logged in as ${expectedName})`,
                            }));
                            if (lastAlertStateRef.current !== alertKey) {
                              lastAlertStateRef.current = alertKey;
                              triggerCooldownAlert(alertKey, {
                                toastMessage: `❌ Face Mismatch! You are logged in as ${expectedName} (${expectedCode}), but ${matchedProfile.employee_name}'s face was detected. Proxy punching is strictly blocked in ESS.`,
                                toastType: "error",
                                cooldownMs: 8000,
                              });
                            }
                            setDetectedEmployeeStatus(null);
                            return;
                          }
                        }
                      }

                      // Dynamic Location Resolution: manually selected location OR worker's assigned location
                      const currentLocList = locationsListRef.current;
                      let locToUse: WorkLocationItem | null = null;
                      if (selectedLocationCodeRef.current && selectedLocationCodeRef.current !== "CLEAR_SELECTION") {
                        locToUse = matchWorkLocation(currentLocList, selectedLocationCodeRef.current) || {
                          code: selectedLocationCodeRef.current,
                          name: selectedLocationCodeRef.current,
                        };
                      } else {
                        const dbEmp = dbEmployeesMapRef.current ? getDatabaseEmployee(dbEmployeesMapRef.current, matchedProfile.employee_code) : null;
                        const autoLocStr =
                          (matchedProfile.location && matchedProfile.location !== "—" ? matchedProfile.location : null) ||
                          (dbEmp?.location && dbEmp.location !== "—" ? dbEmp.location : null) ||
                          (dbEmp?.working_location && dbEmp.working_location !== "—" ? dbEmp.working_location : null) ||
                          matchedProfile.employee_category ||
                          "Factory";
                        locToUse = matchWorkLocation(currentLocList, autoLocStr) || {
                          code: autoLocStr,
                          name: autoLocStr,
                        };
                      }

                      const coordStr =
                        locToUse?.coordinates ||
                        (locToUse?.latitude && locToUse?.longitude ? `${locToUse.latitude}, ${locToUse.longitude}` : "");
                      const parsedLoc = parseCoordinates(coordStr);

                      if (!parsedLoc) {
                        const alertKey = `no_coordinates_${locToUse?.code || "unknown"}`;
                        setFaceCountStatus((prev) => ({
                          ...status,
                          isAligned: false,
                          statusMessage: `❌ No coordinates for "${locToUse?.name || "assigned location"}"`,
                        }));
                        if (lastAlertStateRef.current !== alertKey) {
                          lastAlertStateRef.current = alertKey;
                          triggerCooldownAlert(alertKey, {
                            toastMessage: `No coordinates configured for work location "${locToUse?.name}". Attendance cannot be punched.`,
                          });
                        }
                        return;
                      }

                      const code = matchedProfile.employee_code.trim().toUpperCase();
                      const persistentRemaining = getPersistentEmployeeCooldownRemainingSec(code);

                      const lastPunch = await fetchLatestPunchToday(matchedProfile.employee_code);
                      const lastPunchType = lastPunch?.punch_type || null;
                      const allowed: "CHECK_IN" | "CHECK_OUT" = lastPunchType === "CHECK_IN" ? "CHECK_OUT" : "CHECK_IN";

                      setDetectedEmployeeStatus((prev) => {
                        if (
                          prev?.employee_code === matchedProfile.employee_code &&
                          prev?.allowedPunchType === allowed &&
                          prev?.lastPunchType === lastPunchType
                        ) {
                          return prev;
                        }
                        return {
                          employee_code: matchedProfile.employee_code,
                          employee_name: matchedProfile.employee_name,
                          lastPunchType,
                          lastPunchTime: lastPunch?.punch_time,
                          allowedPunchType: allowed,
                        };
                      });

                      // Check if employee is in 2-minute punch cooling period
                      if (persistentRemaining > 0) {
                        const mins = Math.floor(persistentRemaining / 60);
                        const secs = persistentRemaining % 60;
                        const timeStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;

                        setActiveCooldownTimer({
                          employee_code: matchedProfile.employee_code,
                          employee_name: matchedProfile.employee_name,
                          remainingSeconds: persistentRemaining,
                        });

                        const msg = `⏳ Cooling Period Active (${timeStr}) - ${matchedProfile.employee_name}`;
                        setFaceCountStatus((prev) => ({
                          ...status,
                          isAligned: false,
                          statusMessage: msg,
                        }));

                        const alertKey = `punch_cooldown_${code}`;
                        if (lastAlertStateRef.current !== alertKey) {
                          lastAlertStateRef.current = alertKey;
                          triggerCooldownAlert(alertKey, {
                            toastMessage: `⏳ ${matchedProfile.employee_name} is in a 2-minute cooling period (${timeStr} remaining).`,
                            toastType: "info",
                            cooldownMs: 8000,
                          });
                        }
                        return;
                      } else {
                        // NOT in punch cooling period
                        setActiveCooldownTimer(null);

                        // Check live geofence distance if GPS is available
                        let isOutOfRange = false;
                        if (gpsData && parsedLoc) {
                          const distanceKm = calculateHaversineDistanceKm(
                            gpsData.latitude,
                            gpsData.longitude,
                            parsedLoc.latitude,
                            parsedLoc.longitude
                          );
                          if (distanceKm > 1.0) {
                            isOutOfRange = true;
                            const alertKey = "out_of_location";
                            setFaceCountStatus((prev) => ({
                              ...status,
                              isAligned: false,
                              statusMessage: `❌ Out of Location (${distanceKm.toFixed(2)} km away)`,
                            }));
                            if (lastAlertStateRef.current !== alertKey) {
                              lastAlertStateRef.current = alertKey;
                              triggerCooldownAlert(alertKey, {
                                toastMessage: `OUT OF WORK LOCATION! You are ${distanceKm.toFixed(2)} km away from "${locToUse?.name}". Maximum allowed distance is 1.0 km.`,
                              });
                            }
                          }
                        }

                        if (!isOutOfRange) {
                          lastAlertStateRef.current = "";
                          const msg = `✓ Face Aligned: Capturing ${matchedProfile.employee_name}...`;
                          setFaceCountStatus((prev) => ({
                            ...status,
                            statusMessage: msg,
                          }));

                          if (!isScanningRef.current) {
                            handleScanAndPunchRef.current(matchedProfile, Number((1 - match.distance).toFixed(2)));
                          }
                        }
                      }
                    }
                  } else {
                    // Face aligned but not matched in registered profiles
                    const alertKey = "unrecognized_face";
                    setFaceCountStatus((prev) => ({
                      ...status,
                      isAligned: false,
                      statusMessage: "⚠️ Face not recognized. Please enroll in Face Registration",
                    }));
                    if (lastAlertStateRef.current !== alertKey) {
                      lastAlertStateRef.current = alertKey;
                      triggerCooldownAlert(alertKey, {
                        toastMessage: "Face not recognized! Please ensure the employee is enrolled in Face Registration.",
                      });
                    }
                  }
                } else {
                  setFaceCountStatus(status);
                }
              } catch (e) {
                setFaceCountStatus(status);
              }
            } else {
              const alertKey = "no_registered_faces";
              setFaceCountStatus((prev) => ({
                ...status,
                isAligned: false,
                statusMessage: "⚠️ No registered faces found in database",
              }));
              if (lastAlertStateRef.current !== alertKey) {
                lastAlertStateRef.current = alertKey;
                triggerCooldownAlert(alertKey, {
                  toastMessage: "No registered faces found. Please register employee faces in Face Registration tab first.",
                });
              }
            }
          } else {
            if (status.isMultiple || status.count > 1) {
              setDetectedEmployeeStatus(null);
              setActiveCooldownTimer(null);
              const alertKey = `multiple_faces_${status.count}`;
              if (lastAlertStateRef.current !== alertKey) {
                lastAlertStateRef.current = alertKey;
                triggerCooldownAlert(alertKey, {
                  toastMessage: `❌ Multiple faces detected (${status.count} people)! Attendance is strictly blocked. Only 1 person allowed in camera frame.`,
                  toastType: "error",
                  cooldownMs: 5000,
                });
              }
            } else {
              lastAlertStateRef.current = "";
            }
            setFaceCountStatus(status);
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
  }, [mounted, modelReady, isCameraOn]);

  return (
    <div className="w-full space-y-3 sm:space-y-4 max-w-5xl mx-auto">
      {/* Work Location & GPS Header Bar */}
      <Card className="border-border shadow-sm">
        <CardContent className="p-2.5 sm:p-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3 items-center">
            {/* Work Location: Read-Only for ESS & Public Kiosk; Dropdown for HR Admin */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-primary" />
                  Work Location
                </span>
                <div className="flex items-center gap-2">
                  {locationGeofence?.hasCoords && (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                        locationGeofence.isWithinRadius
                          ? "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950 dark:text-rose-300 animate-pulse"
                      }`}
                      title={`Target Coordinates: ${locationGeofence.targetLat?.toFixed(4)}, ${locationGeofence.targetLon?.toFixed(4)}`}
                    >
                      {locationGeofence.distanceKm !== null ? `${locationGeofence.distanceKm.toFixed(2)} km` : ""}
                      {locationGeofence.isWithinRadius ? " (Within 1km)" : " (Out of Range)"}
                    </span>
                  )}
                  {!isESS && !isStandalonePublic && selectedLocationCode && selectedLocationCode !== "CLEAR_SELECTION" && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLocationCode("");
                        selectedLocationCodeRef.current = "";
                      }}
                      className="text-[11px] text-muted-foreground hover:text-destructive flex items-center gap-0.5 tracking-normal lowercase font-normal hover:underline"
                      title="Unselect location (will auto-resolve from matched employee profile)"
                    >
                      <X className="h-3 w-3" /> unselect (auto)
                    </button>
                  )}
                </div>
              </div>

              {isESS || isStandalonePublic ? (
                /* ESS & Public Kiosk: Read-Only Value Box */
                <div
                  className="p-1.5 px-2.5 bg-muted/60 rounded border border-border/80 flex items-center justify-between text-xs h-9"
                  title={`Assigned Work Location: ${activeDisplayLocationName}`}
                >
                  <div className="flex items-center gap-2 overflow-hidden w-full">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        activeDisplayLocationName !== "No Locations"
                          ? "bg-primary/80"
                          : "bg-muted-foreground/40"
                      }`}
                    />
                    <span
                      className={`text-xs truncate ${
                        activeDisplayLocationName !== "No Locations"
                          ? "font-semibold text-foreground"
                          : "font-normal text-muted-foreground italic"
                      }`}
                    >
                      {activeDisplayLocationName}
                    </span>
                  </div>
                </div>
              ) : (
                /* HR Admin Mode: Select Dropdown */
                <Select
                  value={selectedLocation?.code || selectedLocationCode || "CLEAR_SELECTION"}
                  onValueChange={(val) => {
                    const nextVal = !val || val === "CLEAR_SELECTION" ? "" : val;
                    setSelectedLocationCode(nextVal);
                    selectedLocationCodeRef.current = nextVal;
                  }}
                >
                  <SelectTrigger className="w-full text-xs sm:text-sm font-medium h-9">
                    <SelectValue placeholder="No Locations">
                      {activeDisplayLocationName !== "No Locations" ? activeDisplayLocationName : "No Locations"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CLEAR_SELECTION" className="text-muted-foreground italic font-normal">
                      -- Auto-Detect from Employee Profile --
                    </SelectItem>
                    {locationsList
                      .filter((loc) => loc.code && loc.code !== "CLEAR_SELECTION")
                      .map((loc) => (
                        <SelectItem key={loc.code} value={loc.code}>
                          {loc.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* GPS Status & Refresh */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Navigation className="h-3.5 w-3.5 text-emerald-600" />
                  Device GPS Location
                </span>
                <button
                  onClick={refreshGPS}
                  disabled={gpsLoading}
                  className="text-[11px] text-primary hover:underline flex items-center gap-1 font-normal lowercase tracking-normal cursor-pointer"
                  title="Click to refresh device GPS coordinates and location name"
                >
                  <RefreshCw className={`h-3 w-3 ${gpsLoading ? "animate-spin" : ""}`} /> Refresh GPS
                </button>
              </div>
              <div
                className="p-1.5 px-2.5 bg-muted/60 rounded border border-border/80 flex items-center justify-between text-xs h-9"
                title={
                  gpsData
                    ? `Device GPS: ${gpsData.latitude.toFixed(6)}, ${gpsData.longitude.toFixed(6)} | Location: ${gpsAddress || "Acquired"} | Accuracy: ±${Math.round(gpsData.accuracy)}m`
                    : "GPS Status"
                }
              >
                {gpsData ? (
                  <div className="flex items-center gap-2 overflow-hidden w-full">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                    <div className="flex items-center gap-1.5 truncate flex-1 min-w-0">
                      <span className="font-semibold text-foreground text-[11px] truncate max-w-[150px] sm:max-w-[220px]">
                        {gpsAddress || "Detecting Location Name..."}
                      </span>
                      <span className="font-mono text-muted-foreground text-[10px] hidden xs:inline shrink-0">
                        ({gpsData.latitude.toFixed(4)}°, {gpsData.longitude.toFixed(4)}°)
                      </span>
                    </div>
                    <span className="text-emerald-700 dark:text-emerald-300 font-medium text-[10px] shrink-0 bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                      ±{Math.round(gpsData.accuracy)}m
                    </span>
                  </div>
                ) : gpsError ? (
                  <div className="flex items-center justify-between w-full">
                    <span className="text-rose-600 font-medium text-[11px] flex items-center gap-1 truncate">
                      <AlertTriangle className="h-3 w-3 shrink-0" /> {gpsError}
                    </span>
                    <button
                      onClick={refreshGPS}
                      className="text-[10px] text-primary hover:underline shrink-0 ml-1 font-normal lowercase"
                    >
                      retry
                    </button>
                  </div>
                ) : (
                  <span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
                    <Loader2 className="h-3 w-3 animate-spin text-primary" /> Acquiring High-Accuracy GPS & Location...
                  </span>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Camera Viewport & Auto Punch */}
      <Card className="border-border shadow-md overflow-hidden flex flex-col">
        {/* Camera Controls Bar */}
        <div className="bg-slate-900 border-b border-slate-800 px-3 sm:px-4 py-2 flex items-center justify-between text-xs text-white">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isAccessDisabledForUser
                  ? "bg-rose-500"
                  : isCameraOn
                  ? "bg-emerald-500 animate-pulse"
                  : "bg-rose-500"
              }`}
            />
            <span className="font-semibold text-xs tracking-wide truncate max-w-[180px] sm:max-w-none">
              {isAccessDisabledForUser
                ? "Biometric Access Disabled (Camera Locked)"
                : isCameraOn
                ? "Live Biometric Camera Feed"
                : "Camera Off (Paused)"}
            </span>
          </div>
          <Button
            variant={isCameraOn ? "outline" : "default"}
            size="sm"
            disabled={isAccessDisabledForUser}
            onClick={() => {
              if (isAccessDisabledForUser) {
                toast.error("Camera cannot be turned on because biometric access is disabled by Admin.");
                return;
              }
              setIsCameraOn((prev) => !prev);
            }}
            className={`h-7 text-xs font-semibold gap-1.5 px-2.5 sm:px-3 transition-all ${
              isAccessDisabledForUser
                ? "bg-slate-800 text-slate-500 border-slate-700 cursor-not-allowed opacity-60"
                : isCameraOn
                ? "bg-slate-800 hover:bg-slate-700 text-rose-300 border-rose-500/30 hover:text-rose-200"
                : "bg-emerald-600 hover:bg-emerald-700 text-white shadow"
            }`}
          >
            {isAccessDisabledForUser ? (
              <>
                <CameraOff className="h-3.5 w-3.5" /> <span className="hidden xs:inline">Camera</span> Locked
              </>
            ) : isCameraOn ? (
              <>
                <CameraOff className="h-3.5 w-3.5" /> <span className="hidden xs:inline">Turn Camera</span> Off
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5" /> <span className="hidden xs:inline">Turn Camera</span> On
              </>
            )}
          </Button>
        </div>

        <div
          className={`relative bg-slate-950 h-[360px] xs:h-[390px] sm:h-[430px] md:h-[470px] w-full flex items-center justify-center overflow-hidden transition-all duration-300 border-2 ${
            isAccessDisabledForUser
              ? "border-rose-900/60 shadow-[inset_0_0_24px_rgba(244,63,94,0.15)]"
              : isCameraOn && faceCountStatus.isAligned
              ? "border-emerald-500 shadow-[inset_0_0_24px_rgba(16,185,129,0.3)]"
              : isCameraOn && faceCountStatus.isMultiple
              ? "border-rose-500 shadow-[inset_0_0_24px_rgba(244,63,94,0.3)]"
              : "border-slate-800"
          }`}
        >
          {isAccessDisabledForUser ? (
            <div className="flex flex-col items-center justify-center text-center p-6 sm:p-8 space-y-3.5 text-slate-300">
              <div className="p-3.5 sm:p-4 rounded-full bg-rose-950/80 border border-rose-500/50 text-rose-400 animate-pulse shadow-lg">
                <CameraOff className="h-10 w-10 sm:h-12 sm:w-12 text-rose-400" />
              </div>
              <div className="space-y-1">
                <Badge className="bg-rose-600 text-white font-bold text-xs uppercase tracking-wider mb-1">
                  Access Disabled by Admin
                </Badge>
                <h4 className="font-bold text-white text-sm sm:text-base">Camera is Locked &amp; Attendance Disabled</h4>
                <p className="text-xs text-rose-200/80 mt-1 max-w-sm leading-relaxed">
                  Your biometric face attendance access has been turned <strong className="text-white">OFF</strong> in Face Registration. The camera is locked and attendance cannot be marked. Please contact HR / Administrator to re-enable access.
                </p>
              </div>
              <Button
                disabled={true}
                size="sm"
                className="bg-slate-800 border border-slate-700 text-slate-400 cursor-not-allowed h-8 sm:h-9 px-4 text-xs font-semibold gap-1.5 opacity-60"
              >
                <Power className="h-3.5 w-3.5" /> Camera Locked (Access Disabled)
              </Button>
            </div>
          ) : isCameraOn ? (
            mounted ? (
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
            )
          ) : (
            <div className="flex flex-col items-center justify-center text-center p-6 sm:p-8 space-y-3.5 text-slate-300">
              <div className="p-3.5 sm:p-4 rounded-full bg-slate-900 border border-slate-800 text-slate-400">
                <CameraOff className="h-10 w-10 sm:h-12 sm:w-12 text-slate-400" />
              </div>
              <div>
                <h4 className="font-semibold text-white text-sm sm:text-base">Camera is Turned Off</h4>
                <p className="text-xs text-slate-400 mt-1 max-w-xs">Turn on the camera to scan face and punch attendance.</p>
              </div>
              <Button
                onClick={() => setIsCameraOn(true)}
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 sm:h-9 px-4 text-xs font-semibold gap-1.5 shadow"
              >
                <Camera className="h-3.5 w-3.5" /> Turn Camera On
              </Button>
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
              boxes={faceCountStatus.boxes}
              isAligned={faceCountStatus.isAligned}
              isMultiple={faceCountStatus.isMultiple}
              isCameraOn={isCameraOn}
              employeeName={faceCountStatus.isMultiple ? undefined : detectedEmployeeStatus?.employee_name}
              isCapturing={isScanning}
              mirrored={true}
              statusMessage={faceCountStatus.statusMessage}
            />
          )}

          {/* Full Screen Viewport Status Badges (shown only when camera is ON) */}
          {isCameraOn && (
            <>
              {/* Bottom Dynamic Status Badge */}
              <div className="absolute bottom-2.5 sm:bottom-3.5 left-0 right-0 flex justify-center pointer-events-none px-3 z-20">
                <span
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 backdrop-blur-md text-white text-[11px] sm:text-xs rounded-full font-semibold transition-all duration-300 shadow-lg text-center max-w-[92%] ${faceCountStatus.isAligned
                      ? "bg-emerald-600/95 border border-emerald-400/70"
                      : faceCountStatus.isMultiple || faceCountStatus.statusMessage?.includes("Covered")
                        ? "bg-rose-600/95 border border-rose-400/70 animate-bounce"
                        : faceCountStatus.statusMessage?.includes("⚠️")
                          ? "bg-amber-600/95 border border-amber-400/70"
                          : "bg-slate-800/95 border border-slate-700"
                    }`}
                >
                  {faceCountStatus.statusMessage || (faceCountStatus.isAligned ? "✓ Face Detected - Ready" : "✕ Looking for Face...")}
                </span>
              </div>

              {/* Top Banner Status */}
              <div className="absolute top-2.5 left-2.5 right-2.5 flex justify-between items-center gap-2 pointer-events-none">
                <Badge
                  variant="secondary"
                  className="bg-black/70 backdrop-blur-md text-white border-white/20 font-medium text-[11px] sm:text-xs shadow truncate max-w-[160px] sm:max-w-none"
                >
                  <MapPin className="h-3 w-3 mr-1 text-primary shrink-0" />
                  <span className="truncate">
                    {selectedLocation
                      ? locationGeofence && !locationGeofence.hasCoords
                        ? `${selectedLocation.name} (No GPS Coords)`
                        : selectedLocation.name
                      : "Location Not Selected"}
                  </span>
                </Badge>

                <Badge
                  className={`backdrop-blur-md font-semibold text-[11px] sm:text-xs px-2.5 sm:px-3 py-0.5 sm:py-1 shadow shrink-0 ${punchMode === "CHECK_OUT"
                      ? "bg-blue-600/90 text-white"
                      : punchMode === "CHECK_IN"
                        ? "bg-emerald-600/90 text-white"
                        : "bg-purple-600/90 text-white"
                    }`}
                >
                  {punchMode === "CHECK_OUT"
                    ? "Action: Check Out"
                    : punchMode === "CHECK_IN"
                      ? "Action: Check In"
                      : "Action: Auto"}
                </Badge>
              </div>
            </>
          )}

          {/* Freeze Screen Overlay with OK Button when attendance is captured */}
          {recentPunchResult && (
            <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 z-30 animate-in fade-in zoom-in-95 duration-200">
              <div className="bg-card text-card-foreground border border-border shadow-2xl rounded-2xl max-w-sm w-full p-4 sm:p-5 flex flex-col items-center text-center space-y-3.5">
                <div className="relative">
                  <div
                    className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center text-white shadow-lg ${
                      recentPunchResult.type === "CHECK_IN"
                        ? "bg-gradient-to-tr from-emerald-600 to-teal-500 shadow-emerald-500/30"
                        : "bg-gradient-to-tr from-blue-600 to-indigo-500 shadow-blue-500/30"
                    }`}
                  >
                    {recentPunchResult.type === "CHECK_IN" ? (
                      <LogIn className="h-7 w-7 sm:h-8 sm:w-8" />
                    ) : (
                      <LogOut className="h-7 w-7 sm:h-8 sm:w-8" />
                    )}
                  </div>
                  <div className="absolute -bottom-1 -right-1 bg-emerald-500 text-white rounded-full p-1 shadow">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                </div>

                <div className="space-y-1">
                  <Badge
                    className={`font-semibold text-[11px] sm:text-xs px-2.5 py-0.5 uppercase tracking-wider ${
                      recentPunchResult.type === "CHECK_IN"
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                        : "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30"
                    }`}
                  >
                    {recentPunchResult.type === "CHECK_IN" ? "✅ Checked In" : "🚪 Checked Out"}
                  </Badge>
                  <h3 className="text-base sm:text-lg font-bold text-foreground truncate max-w-[280px]">
                    {recentPunchResult.record.employee_name}
                  </h3>
                  <p className="text-xs font-mono text-muted-foreground">
                    Code: <span className="text-primary font-bold">{recentPunchResult.record.employee_code}</span>
                  </p>
                </div>

                {/* Details box */}
                <div className="w-full bg-muted/60 rounded-lg p-2.5 sm:p-3 text-xs text-muted-foreground space-y-1.5 border border-border/60 text-left">
                  <div className="flex justify-between items-center">
                    <span>Location:</span>
                    <span className="font-semibold text-foreground truncate max-w-[170px]">
                      {recentPunchResult.record.location_name || "Factory"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>Time:</span>
                    <span className="font-semibold text-foreground font-mono">
                      {new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                    </span>
                  </div>
                  <div className="flex justify-between items-center pt-1 border-t border-border/50 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    <span>Duplicate Guard:</span>
                    <span className="bg-emerald-500/10 px-1.5 py-0.5 rounded font-bold">2m Cooldown Active</span>
                  </div>
                </div>

                {/* OK Button to unfreeze screen */}
                <Button
                  onClick={() => setRecentPunchResult(null)}
                  className="w-full h-10 font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-md flex items-center justify-center gap-2 text-sm"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  OK (Done)
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Bar */}
        <CardContent className="p-3 sm:p-3.5 bg-card border-t border-border flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          {/* Punch Mode Switcher with Real-Time Face Recognition & Previous Transaction Intelligence */}
          {(() => {
            const activeEmployeeStatus = detectedEmployeeStatus || (effectiveLastTransaction ? {
              employee_code: effectiveLastTransaction.employee_code,
              employee_name: effectiveLastTransaction.employee_name,
              lastPunchType: effectiveLastTransaction.punch_type,
              lastPunchTime: effectiveLastTransaction.punch_time,
              allowedPunchType: effectiveLastTransaction.punch_type === "CHECK_IN" ? ("CHECK_OUT" as const) : ("CHECK_IN" as const),
            } : null);

            const isCheckInDisabled = activeEmployeeStatus?.allowedPunchType === "CHECK_OUT"; // already checked in
            const isCheckOutDisabled = activeEmployeeStatus?.allowedPunchType === "CHECK_IN"; // not checked in

            return (
              <div className="flex flex-col gap-1.5 w-full md:w-auto">
                <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-muted rounded-lg w-full sm:w-auto shrink-0">
                  <Button
                    type="button"
                    variant={punchMode === "AUTO" ? "default" : "ghost"}
                    size="sm"
                    onClick={() => setPunchMode("AUTO")}
                    className="h-8 text-xs font-semibold gap-1 px-2"
                    title="Automatically alternate Check-In and Check-Out based on employee transaction history"
                  >
                    <Sparkles className="h-3 w-3 shrink-0" /> Auto
                  </Button>
                  <Button
                    type="button"
                    variant={punchMode === "CHECK_IN" ? "default" : "ghost"}
                    size="sm"
                    onClick={() => {
                      if (isCheckInDisabled) {
                        triggerCooldownAlert("checkin_disabled", {
                          toastMessage: `⚠️ ${activeEmployeeStatus?.employee_name || "Employee"} is already Checked In! Check-In is disabled for this transaction.`,
                          toastType: "warning",
                          cooldownMs: 10000,
                        });
                        return;
                      }
                      setPunchMode("CHECK_IN");
                    }}
                    disabled={isCheckInDisabled && punchMode !== "CHECK_IN"}
                    className={`h-8 text-xs font-semibold gap-1 px-2 ${punchMode === "CHECK_IN"
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                        : isCheckInDisabled
                          ? "opacity-40 cursor-not-allowed text-muted-foreground"
                          : ""
                      }`}
                    title={
                      isCheckInDisabled
                        ? `Disabled: ${activeEmployeeStatus?.employee_name || "Employee"} is already checked in`
                        : "Check In"
                    }
                  >
                    <LogIn className="h-3 w-3 shrink-0" /> Check In
                    {isCheckInDisabled && (
                      <span className="text-[9px] opacity-70 ml-0.5 hidden xs:inline">(Disabled)</span>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant={punchMode === "CHECK_OUT" ? "default" : "ghost"}
                    size="sm"
                    onClick={() => {
                      if (isCheckOutDisabled) {
                        triggerCooldownAlert("checkout_disabled", {
                          toastMessage: `⚠️ ${activeEmployeeStatus?.employee_name || "Employee"} has not Checked In yet today! Check-Out is disabled.`,
                          toastType: "warning",
                          cooldownMs: 10000,
                        });
                        return;
                      }
                      setPunchMode("CHECK_OUT");
                    }}
                    disabled={isCheckOutDisabled && punchMode !== "CHECK_OUT"}
                    className={`h-8 text-xs font-semibold gap-1 px-2 ${punchMode === "CHECK_OUT"
                        ? "bg-blue-600 hover:bg-blue-700 text-white"
                        : isCheckOutDisabled
                          ? "opacity-40 cursor-not-allowed text-muted-foreground"
                          : ""
                      }`}
                    title={
                      isCheckOutDisabled
                        ? `Disabled: ${activeEmployeeStatus?.employee_name || "Employee"} has not checked in yet`
                        : "Check Out"
                    }
                  >
                    <LogOut className="h-3 w-3 shrink-0" /> Check Out
                    {isCheckOutDisabled && (
                      <span className="text-[9px] opacity-70 ml-0.5 hidden xs:inline">(Disabled)</span>
                    )}
                  </Button>
                </div>

                {/* Real-time Employee Detection & Previous Log Status */}
                {activeEmployeeStatus && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground pt-0.5">
                    <Clock className="h-3 w-3 text-primary shrink-0" />
                    <span className="truncate max-w-[120px] sm:max-w-[150px] font-semibold text-foreground">
                      {activeEmployeeStatus.employee_name}:
                    </span>
                    <span>Prev:</span>
                    <Badge
                      variant="outline"
                      className={`text-[9px] px-1 py-0 ${activeEmployeeStatus.lastPunchType === "CHECK_IN"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                          : "bg-blue-50 text-blue-700 border-blue-300"
                        }`}
                    >
                      {activeEmployeeStatus.lastPunchType === "CHECK_IN" ? "Checked In" : "Checked Out / None"}
                    </Badge>
                    <span>→ Next:</span>
                    <span className="font-bold text-foreground">
                      {activeEmployeeStatus.allowedPunchType === "CHECK_OUT" ? "Check-Out" : "Check-In"}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}
        </CardContent>
      </Card>
    </div>
  );
}
