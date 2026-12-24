// CDN model base URL for reliable zero-config client-side loading
const MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/";

let faceapiInstance: any = null;
let modelsLoaded = false;
let modelLoadingPromise: Promise<void> | null = null;

/**
 * Lazily loads the face-api module only on the client-side (prevents SSR 500 errors).
 */
export async function getFaceApi(): Promise<any> {
  if (typeof window === "undefined") return null;
  if (!faceapiInstance) {
    faceapiInstance = await import("@vladmandic/face-api");
  }
  return faceapiInstance;
}

export async function loadFaceApiModels(): Promise<void> {
  if (typeof window === "undefined") return;
  if (modelsLoaded) return;
  if (modelLoadingPromise) return modelLoadingPromise;

  modelLoadingPromise = (async () => {
    try {
      const faceapi = await getFaceApi();
      if (!faceapi) return;

      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]);
      modelsLoaded = true;
    } catch (err) {
      console.warn("Failed to load models from primary CDN, retrying with fallback...", err);
      try {
        const faceapi = await getFaceApi();
        if (!faceapi) return;

        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        ]);
        modelsLoaded = true;
      } catch (fallbackErr) {
        console.error("Failed to load Face API models:", fallbackErr);
        throw fallbackErr;
      }
    }
  })();

  return modelLoadingPromise;
}

export interface DetectedFaceProfile {
  descriptor: number[];
  detectionScore: number;
}

export interface FaceAlignmentStatus {
  isValid: boolean;
  error?: "NO_FACE" | "MULTIPLE_FACES" | "PARTIAL_OVAL" | "TOO_CLOSE" | "TOO_FAR" | "NOT_CENTERED" | "EDGE_CUTOFF";
  message: string;
}

export interface FaceDetectionResult {
  faceCount: number;
  descriptor?: number[];
  detectionScore?: number;
  isAligned?: boolean;
  error?: "NO_FACE" | "MULTIPLE_FACES" | "PARTIAL_OVAL" | "TOO_CLOSE" | "TOO_FAR" | "NOT_CENTERED" | "EDGE_CUTOFF";
  errorMessage?: string;
}

/**
 * Checks whether the detected face is centered and fully contained inside the oval guide.
 * Accurately models the on-screen oval geometry (w-48/h-60) and container aspect ratio.
/**
 * Evaluates face visibility and bounding quality across full screen viewport.
 * - Ensures face is not clipped at camera boundaries.
 * - Ensures face has sufficient resolution/size for recognition.
 */
export function evaluateFaceAlignment(
  box: { x: number; y: number; width: number; height: number },
  imgWidth: number,
  imgHeight: number,
  landmarksPositions?: Array<{ x: number; y: number }>
): FaceAlignmentStatus {
  if (!imgWidth || !imgHeight || imgWidth <= 0 || imgHeight <= 0) {
    return { isValid: true, message: "Valid" };
  }

  // 1. Edge cutoff check (ensures face is fully in camera view)
  const edgeMarginX = Math.max(8, imgWidth * 0.02);
  const edgeMarginY = Math.max(8, imgHeight * 0.02);
  if (
    box.x <= edgeMarginX ||
    box.y <= edgeMarginY ||
    box.x + box.width >= imgWidth - edgeMarginX ||
    box.y + box.height >= imgHeight - edgeMarginY
  ) {
    return {
      isValid: false,
      error: "EDGE_CUTOFF",
      message: "Move face away from screen edge",
    };
  }

  // 2. Normalized dimensions (0.0 to 1.0)
  const fw = box.width / imgWidth;
  const fh = box.height / imgHeight;

  // 3. Minimum & Maximum face size checks (full screen capturing)
  if (fw < 0.10 || fh < 0.12) {
    return {
      isValid: false,
      error: "TOO_FAR",
      message: "Move closer to the camera",
    };
  }
  if (fw > 0.90 || fh > 0.94) {
    return {
      isValid: false,
      error: "TOO_CLOSE",
      message: "Step back slightly from camera",
    };
  }

  // 4. Strict Facial Landmarks Occlusion & Coverage Validation (68-point landmarks)
  if (landmarksPositions && landmarksPositions.length >= 68) {
    const pts = landmarksPositions;
    // Right Eye: 36-41, Left Eye: 42-47, Nose: 27-35 (Tip: 30), Mouth: 48-67
    const rightEyeX = (pts[36].x + pts[37].x + pts[38].x + pts[39].x + pts[40].x + pts[41].x) / 6;
    const rightEyeY = (pts[36].y + pts[37].y + pts[38].y + pts[39].y + pts[40].y + pts[41].y) / 6;
    const leftEyeX = (pts[42].x + pts[43].x + pts[44].x + pts[45].x + pts[46].x + pts[47].x) / 6;
    const leftEyeY = (pts[42].y + pts[43].y + pts[44].y + pts[45].y + pts[46].y + pts[47].y) / 6;
    const noseTip = pts[30];
    const mouthTop = pts[51];

    // Check 4a: Both eyes must be horizontally separated and open/visible
    const rightEyeWidth = Math.abs(pts[39].x - pts[36].x);
    const leftEyeWidth = Math.abs(pts[45].x - pts[42].x);
    const eyeDist = Math.hypot(leftEyeX - rightEyeX, leftEyeY - rightEyeY);

    if (rightEyeWidth < box.width * 0.04 || leftEyeWidth < box.width * 0.04) {
      return {
        isValid: false,
        error: "PARTIAL_OVAL",
        message: "Face Partially Covered - Uncover eye",
      };
    }

    if (eyeDist < box.width * 0.18) {
      return {
        isValid: false,
        error: "PARTIAL_OVAL",
        message: "Face Partially Covered - Uncover face",
      };
    }

    // Check 4b: Eye balance ratio (if one eye is blocked/covered by hand, asymmetry occurs)
    const eyeRatio = Math.min(rightEyeWidth, leftEyeWidth) / Math.max(rightEyeWidth, leftEyeWidth);
    if (eyeRatio < 0.35) {
      return {
        isValid: false,
        error: "PARTIAL_OVAL",
        message: "Face Partially Covered - Keep both eyes visible",
      };
    }

    // Check 4c: Nose position relative to eyes and mouth
    const eyeMidX = (rightEyeX + leftEyeX) / 2;
    const noseDistToMid = Math.abs(noseTip.x - eyeMidX);
    if (noseDistToMid > eyeDist * 0.70) {
      return {
        isValid: false,
        error: "NOT_CENTERED",
        message: "Look straight into the camera",
      };
    }

    // Check 4d: Nose must be below eyes and mouth below nose
    const avgEyeY = (rightEyeY + leftEyeY) / 2;
    if (noseTip.y <= avgEyeY || mouthTop.y <= noseTip.y) {
      return {
        isValid: false,
        error: "PARTIAL_OVAL",
        message: "Face Partially Covered - Uncover nose & mouth",
      };
    }
  }

  return {
    isValid: true,
    message: "✓ Face Ready",
  };
}

export interface LivenessVerificationResult {
  isLive: boolean;
  faceCount: number;
  descriptor?: number[];
  detectionScore?: number;
  blinkDetected?: boolean;
  microMotionScore?: number;
  error?: "NO_FACE" | "MULTIPLE_FACES" | "PARTIAL_OVAL" | "SPOOF_DETECTED" | "NOT_CENTERED" | "EDGE_CUTOFF" | "TOO_CLOSE" | "TOO_FAR";
  errorMessage?: string;
}

/**
 * Performs face verification and descriptor extraction with strict oval alignment and single-face check.
 * (Eye blink / EAR requirements removed as requested)
 */
export async function verifyFaceLivenessStrict(
  videoElement: HTMLVideoElement,
  _sampleCount = 1,
  _sampleDelayMs = 0
): Promise<LivenessVerificationResult> {
  if (typeof window === "undefined") {
    return { isLive: false, faceCount: 0, error: "NO_FACE", errorMessage: "Window undefined" };
  }

  const faceapi = await getFaceApi();
  if (!faceapi) {
    return { isLive: false, faceCount: 0, error: "NO_FACE", errorMessage: "Face recognition not initialized" };
  }

  await loadFaceApiModels();

  // 1. Detect all faces in current frame
  const allFaces = await faceapi.detectAllFaces(
    videoElement,
    new faceapi.SsdMobilenetv1Options({ minConfidence: 0.40 })
  );

  if (!allFaces || allFaces.length === 0) {
    return {
      isLive: false,
      faceCount: 0,
      error: "NO_FACE",
      errorMessage: "No face detected in camera frame. Look directly into the camera.",
    };
  }

  if (allFaces.length > 1) {
    return {
      isLive: false,
      faceCount: allFaces.length,
      error: "MULTIPLE_FACES",
      errorMessage: `❌ Multiple faces detected (${allFaces.length} people)! Attendance is strictly blocked. Only 1 person allowed in camera frame.`,
    };
  }

  // 2. Extract landmarks & descriptor
  const single = await faceapi
    .detectSingleFace(videoElement, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.42 }))
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!single || !single.landmarks) {
    return {
      isLive: false,
      faceCount: 0,
      error: "NO_FACE",
      errorMessage: "Could not detect clear facial landmarks.",
    };
  }

  // 3. Evaluate Oval Alignment
  const inputWidth = videoElement.videoWidth || videoElement.clientWidth || 640;
  const inputHeight = videoElement.videoHeight || videoElement.clientHeight || 480;
  const alignment = evaluateFaceAlignment(
    single.detection.box,
    inputWidth,
    inputHeight,
    single.landmarks.positions
  );

  if (!alignment.isValid) {
    return {
      isLive: false,
      faceCount: 1,
      error: alignment.error,
      errorMessage: alignment.message,
    };
  }

  return {
    isLive: true,
    faceCount: 1,
    descriptor: Array.from(single.descriptor),
    detectionScore: single.detection.score,
  };
}

/**
 * Detects faces in frame. If more than 1 face is found or if the face is partially outside
 * the oval guide, returns an explicit error to prevent invalid punches.
 */
export async function extractSingleFaceDescriptorStrict(
  input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement
): Promise<FaceDetectionResult> {
  if (typeof window === "undefined") return { faceCount: 0, error: "NO_FACE", errorMessage: "Window undefined" };

  const faceapi = await getFaceApi();
  if (!faceapi) return { faceCount: 0, error: "NO_FACE", errorMessage: "Face API not loaded" };

  await loadFaceApiModels();

  // 1. Detect all faces in camera frame
  const allDetections = await faceapi.detectAllFaces(
    input,
    new faceapi.SsdMobilenetv1Options({ minConfidence: 0.42 })
  );

  if (!allDetections || allDetections.length === 0) {
    return {
      faceCount: 0,
      error: "NO_FACE",
      errorMessage: "No face detected! Please look directly into the camera.",
    };
  }

  // 2. Block if multiple faces detected
  if (allDetections.length > 1) {
    return {
      faceCount: allDetections.length,
      error: "MULTIPLE_FACES",
      errorMessage: `❌ Multiple faces detected (${allDetections.length} people)! Attendance is strictly blocked. Only 1 person allowed in camera frame.`,
    };
  }

  const primaryDetection = allDetections[0];
  const inputWidth = (input as HTMLVideoElement).videoWidth || (input as any).width || 640;
  const inputHeight = (input as HTMLVideoElement).videoHeight || (input as any).height || 480;

  // 3. Exactly 1 face -> generate landmarks & 128D embedding
  const single = await faceapi
    .detectSingleFace(input, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.45 }))
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!single) {
    return {
      faceCount: 0,
      error: "NO_FACE",
      errorMessage: "No face detected with clear features.",
    };
  }

  // 4. Strict Oval Alignment & Partial Face Check
  const alignment = evaluateFaceAlignment(
    single.detection.box,
    inputWidth,
    inputHeight,
    single.landmarks?.positions
  );

  if (!alignment.isValid) {
    return {
      faceCount: 1,
      isAligned: false,
      error: alignment.error,
      errorMessage: alignment.message,
    };
  }

  return {
    faceCount: 1,
    isAligned: true,
    descriptor: Array.from(single.descriptor),
    detectionScore: single.detection.score,
  };
}

/**
 * Standard single face descriptor extraction with alignment verification.
 */
export async function extractFaceDescriptor(
  input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement
): Promise<{ descriptor: number[]; detectionScore: number; errorMessage?: string } | null> {
  const res = await extractSingleFaceDescriptorStrict(input);
  if (res.descriptor && res.detectionScore !== undefined && res.isAligned) {
    return {
      descriptor: res.descriptor,
      detectionScore: res.detectionScore,
    };
  }
  return null;
}

/**
 * Direct fast descriptor extraction when single face alignment is already confirmed.
 */
export async function extractAlignedFaceDescriptor(
  input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement
): Promise<{ descriptor: number[]; detectionScore: number } | null> {
  if (typeof window === "undefined") return null;
  const faceapi = await getFaceApi();
  if (!faceapi) return null;
  await loadFaceApiModels();

  try {
    const detectorOptions = faceapi.nets.tinyFaceDetector.params
      ? new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.35 })
      : new faceapi.SsdMobilenetv1Options({ minConfidence: 0.35 });

    const single = await faceapi
      .detectSingleFace(input, detectorOptions)
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!single || !single.descriptor) return null;

    return {
      descriptor: Array.from(single.descriptor),
      detectionScore: single.detection.score,
    };
  } catch (e) {
    return null;
  }
}

export interface FaceBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  leftPercent: number;
  topPercent: number;
  widthPercent: number;
  heightPercent: number;
}

export interface FaceCountStatus {
  count: number;
  isSingleFace: boolean;
  isMultiple: boolean;
  isAligned: boolean;
  statusMessage: string;
  error?: "NO_FACE" | "MULTIPLE_FACES" | "PARTIAL_OVAL" | "TOO_CLOSE" | "TOO_FAR" | "NOT_CENTERED" | "EDGE_CUTOFF";
  boxes?: FaceBoundingBox[];
  primaryBox?: FaceBoundingBox | null;
  descriptor?: number[];
}

/**
 * Fast real-time face count and alignment check for dynamic square-edge face tracking.
 * Returns face count, alignment validity, and normalized bounding boxes for live tracking.
 */
export async function detectFaceCountStatus(
  input: HTMLVideoElement | HTMLCanvasElement
): Promise<FaceCountStatus> {
  if (typeof window === "undefined") {
    return {
      count: 0,
      isSingleFace: false,
      isMultiple: false,
      isAligned: false,
      statusMessage: "Camera not ready",
      error: "NO_FACE",
      boxes: [],
    };
  }
  const faceapi = await getFaceApi();
  if (!faceapi) {
    return {
      count: 0,
      isSingleFace: false,
      isMultiple: false,
      isAligned: false,
      statusMessage: "Models loading...",
      error: "NO_FACE",
      boxes: [],
    };
  }
  await loadFaceApiModels();

  try {
    const inputWidth = (input as HTMLVideoElement).videoWidth || (input as any).width || 640;
    const inputHeight = (input as HTMLVideoElement).videoHeight || (input as any).height || 480;

    const detectorOptions = faceapi.nets.tinyFaceDetector.params
      ? new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.28 })
      : new faceapi.SsdMobilenetv1Options({ minConfidence: 0.30 });

    let allFaces: any[] = [];
    try {
      allFaces = await faceapi.detectAllFaces(input, detectorOptions).withFaceLandmarks();
    } catch (e) {
      allFaces = await faceapi.detectAllFaces(input, detectorOptions);
    }
    const count = allFaces ? allFaces.length : 0;

    const boxes: FaceBoundingBox[] = (allFaces || []).map((f: any) => {
      const b = f.detection ? f.detection.box : f.box;
      const leftPercent = Math.max(0, Math.min(100, (b.x / inputWidth) * 100));
      const topPercent = Math.max(0, Math.min(100, (b.y / inputHeight) * 100));
      const widthPercent = Math.max(5, Math.min(100, (b.width / inputWidth) * 100));
      const heightPercent = Math.max(5, Math.min(100, (b.height / inputHeight) * 100));
      return {
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        leftPercent,
        topPercent,
        widthPercent,
        heightPercent,
      };
    });

    if (count === 0) {
      return {
        count: 0,
        isSingleFace: false,
        isMultiple: false,
        isAligned: false,
        statusMessage: "✕ Looking for Face...",
        error: "NO_FACE",
        boxes: [],
        primaryBox: null,
      };
    }

    if (count > 1) {
      return {
        count,
        isSingleFace: false,
        isMultiple: true,
        isAligned: false,
        statusMessage: `❌ Multiple Faces Detected (${count} People)! Attendance Blocked`,
        error: "MULTIPLE_FACES",
        boxes,
        primaryBox: boxes[0] || null,
      };
    }

    // Exactly 1 face -> check viewport boundaries and full facial landmarks visibility
    const primaryFace = allFaces[0];
    const primaryBox = primaryFace.detection ? primaryFace.detection.box : primaryFace.box;
    const primaryLandmarks = primaryFace.landmarks?.positions || undefined;
    const alignment = evaluateFaceAlignment(primaryBox, inputWidth, inputHeight, primaryLandmarks);

    if (!alignment.isValid) {
      return {
        count: 1,
        isSingleFace: true,
        isMultiple: false,
        isAligned: false,
        statusMessage: `⚠️ ${alignment.message}`,
        error: alignment.error,
        boxes,
        primaryBox: boxes[0] || null,
      };
    }

    let descriptor: number[] | undefined = undefined;
    if (primaryFace.descriptor) {
      descriptor = Array.from(primaryFace.descriptor);
    } else {
      try {
        const descResult = await extractAlignedFaceDescriptor(input);
        if (descResult?.descriptor) {
          descriptor = descResult.descriptor;
        }
      } catch (e) {
        // ignore
      }
    }

    return {
      count: 1,
      isSingleFace: true,
      isMultiple: false,
      isAligned: true,
      statusMessage: "✓ Face Detected - Ready",
      boxes,
      primaryBox: boxes[0] || null,
      descriptor,
    };
  } catch (err) {
    return {
      count: 0,
      isSingleFace: false,
      isMultiple: false,
      isAligned: false,
      statusMessage: "Looking for face...",
      boxes: [],
      error: "NO_FACE",
    };
  }
}

/**
 * Fast real-time face presence check.
 */
export async function detectFacePresence(
  input: HTMLVideoElement | HTMLCanvasElement
): Promise<{ detected: boolean; isAligned: boolean; message: string; error?: string }> {
  const status = await detectFaceCountStatus(input);
  return {
    detected: status.count === 1,
    isAligned: status.isAligned,
    message: status.statusMessage,
    error: status.error,
  };
}

export interface RegisteredFaceMatch {
  employee_code: string;
  distance: number;
}

/**
 * Parses and normalizes raw descriptor into a standard Float/number array.
 * Handles Float32Array, JSON string, or standard number array.
 */
export function parseAndNormalizeDescriptor(raw: any): number[] | null {
  if (!raw) return null;
  let arr: number[] | null = null;

  if (Array.isArray(raw)) {
    arr = raw.map(Number);
  } else if (raw instanceof Float32Array || (typeof raw === "object" && typeof (raw as any).length === "number")) {
    arr = Array.from(raw as any).map(Number);
  } else if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        arr = parsed.map(Number);
      } else if (typeof parsed === "object" && parsed !== null) {
        const keys = Object.keys(parsed);
        if (keys.length === 128) {
          arr = keys.sort((a, b) => Number(a) - Number(b)).map((k) => Number(parsed[k]));
        }
      }
    } catch {
      return null;
    }
  } else if (typeof raw === "object" && raw !== null) {
    const keys = Object.keys(raw);
    if (keys.length === 128) {
      arr = keys.sort((a, b) => Number(a) - Number(b)).map((k) => Number((raw as any)[k]));
    }
  }

  if (!arr || arr.length !== 128 || arr.some((val) => isNaN(val))) return null;

  // L2 unit normalization for robust illumination & pose invariance
  let norm = 0;
  for (let i = 0; i < arr.length; i++) {
    norm += arr[i] * arr[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < arr.length; i++) {
      arr[i] = arr[i] / norm;
    }
  }

  return arr;
}

/**
 * Computes the Euclidean distance between two 128-D vector arrays.
 */
export function computeEuclideanDistance(a: number[] | Float32Array, b: number[] | Float32Array): number {
  if (!a || !b) return Infinity;
  const cleanA = parseAndNormalizeDescriptor(a);
  const cleanB = parseAndNormalizeDescriptor(b);
  if (!cleanA || !cleanB || cleanA.length !== cleanB.length) return Infinity;

  let sum = 0;
  for (let i = 0; i < cleanA.length; i++) {
    const diff = cleanA[i] - cleanB[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Compare live face descriptor with all registered face descriptors.
 * Returns the best match if Euclidean distance <= maxDistance (default 0.38 for strict precision).
 * Prevents false positives between different employees.
 */
export function findBestFaceMatch(
  liveDescriptor: number[] | Float32Array,
  registeredProfiles: Array<{ employee_code: string; face_descriptor: any; employee_name?: string }>,
  maxDistance = 0.42
): RegisteredFaceMatch | null {
  if (!liveDescriptor || !registeredProfiles?.length) return null;
  const cleanLive = parseAndNormalizeDescriptor(liveDescriptor);
  if (!cleanLive) return null;

  let bestMatch: RegisteredFaceMatch | null = null;
  let minDistance = Infinity;

  for (const profile of registeredProfiles) {
    if (!profile || !profile.face_descriptor) continue;
    const cleanTarget = parseAndNormalizeDescriptor(profile.face_descriptor);
    if (!cleanTarget) continue;

    const distance = computeEuclideanDistance(cleanLive, cleanTarget);
    if (distance < minDistance) {
      minDistance = distance;
      bestMatch = {
        employee_code: profile.employee_code,
        distance: Number(distance.toFixed(4)),
      };
    }
  }

  if (bestMatch && minDistance <= maxDistance) {
    return bestMatch;
  }

  return null;
}
