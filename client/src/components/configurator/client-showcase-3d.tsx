import React, { useEffect, useRef, useState, useMemo } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  Share2,
  Download,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  Sun,
  Sunset,
  Building,
  RotateCw,
  Trees,
  Compass,
  Eye,
  Camera,
  Layers,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { Inputs, ProductModule, Box, Run } from "@/lib/engine";
import type { BaySpec, PanelPiece } from "@/lib/products/wall-catalog";
import type { TopoSurveyPoint, BoundarySideSpec } from "./site-run-planner";

export interface ClientShowcase3DProps {
  module: ProductModule;
  inputs: Inputs;
  run: Run;
  project?: any;
  className?: string;
  isStandalone?: boolean;
}

type CameraViewPreset = "all-sides" | "aerial" | "elevation" | "isometric" | "eye-level" | "hero";
type LightingPreset = "daylight" | "sunset" | "studio";

// 3D Layout Trajectory Nodes & Segments
interface WallNode {
  x: number;
  z: number;
  y: number; // Ground elevation in meters
  turnAngleDeg: number;
  headingDeg: number;
  isCorner: boolean;
  bayIndex: number;
}

interface WallSegment {
  bayIndex: number;
  startNode: WallNode;
  endNode: WallNode;
  lengthM: number;
  angleXZ: number; // Radian orientation in XZ plane
  midX: number;
  midZ: number;
  midY: number;
  hasCoping: boolean;
  tierCount: number;
  isCustom: boolean;
  hasRetaining: boolean;
}

export interface SideInfo {
  index: number;
  name: string;
  lengthM: number;
  center: THREE.Vector3;
  midAngleXZ: number;
}

interface LayoutBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  center: THREE.Vector3;
  diagonal: number;
  width: number;
  depth: number;
  heightRange: number;
}

interface ComputedLayout {
  nodes: WallNode[];
  segments: WallSegment[];
  bounds: LayoutBounds;
  totalLengthM: number;
  hasSurveyElevation: boolean;
  sidesInfo: SideInfo[];
}

export function ClientShowcase3D({
  module: m,
  inputs,
  run: r,
  project,
  className = "",
  isStandalone = false,
}: ClientShowcase3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const lightsGroupRef = useRef<THREE.Group | null>(null);

  // Smooth Camera Flight Tweening
  const flightAnimRef = useRef<{
    startCam: THREE.Vector3;
    endCam: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    startTime: number;
    duration: number;
  } | null>(null);
  const isAutoOrbitRef = useRef(false);
  const orbitAngleRef = useRef(0);

  // UI state
  const [activeView, setActiveView] = useState<CameraViewPreset>("all-sides");
  const [selectedSideIdx, setSelectedSideIdx] = useState<number | null>(null);
  const [activeLighting, setActiveLighting] = useState<LightingPreset>("daylight");
  const [isAutoOrbit, setIsAutoOrbit] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Extract dimensions and configuration
  const isDrain = m.key === "drain";
  const drainWidthMm = Number(inputs["width"]) || 1000;
  const drainDepthMm = Number(inputs["depth"]) || Number(inputs["height"]) || 1200;
  const drainWallTMm = Number(inputs["wall_t"] || inputs["wallT"]) || 150;
  const drainBaseTMm = Number(inputs["base_t"] || inputs["baseT"]) || 150;
  const hasCover = String(inputs["cover"]) !== "false" && String(inputs["hasCover"]) !== "false" && inputs["cover"] !== 0;

  const wallHeightMm = isDrain ? drainDepthMm : (Number(inputs["height"]) || 2400);
  const wallLengthMm = Number(inputs["length"]) || 50000;
  const wallSpacingMm = isDrain ? (Number(inputs["length_per_piece"] || inputs["segment_length"]) || 2500) : (Number(inputs["spacing"]) || 6820);
  const concreteGrade = String(inputs["grade"] || "M40");
  const finishType = String(inputs["finish"] || (isDrain ? "Precast Cover" : "Coping cap"));
  const projectName = project?.project_name || project?.name || (inputs["project_name"] as string) || (isDrain ? "Precast Stormwater Drain Project" : "Precast Boundary Wall Project");
  const clientName = project?.client || (inputs["customer_name"] as string) || "Valued Client";

  // Parse bays configuration
  const bays: BaySpec[] = useMemo(() => {
    if (inputs["baysConfig"]) {
      try {
        const parsed = JSON.parse(String(inputs["baysConfig"]));
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }
    const bayCount = Math.max(1, Math.round(wallLengthMm / wallSpacingMm));
    return Array.from({ length: bayCount }, (_, idx) => ({
      id: `bay-${idx + 1}`,
      length: wallSpacingMm,
      angle: 0,
      groundDelta: 0,
      isGate: false,
      hasRetaining: false,
      wallTiers: Math.round(wallHeightMm / 600),
      panelType: "hcs" as const,
      hasCoping: finishType === "Coping cap",
      pieces: [],
      post: { type: "h-col" as const, width: 250, depth: 350, extraHeight: 0 },
      footing: { length: 2500, width: 1250, thickness: 200, socketDepth: 500, depthBelowGround: 1200 },
    }));
  }, [inputs, wallHeightMm, wallLengthMm, wallSpacingMm, finishType]);

  // Read active survey workout from inputs
  const surveyData = useMemo(() => {
    try {
      if (inputs?.surveyPointsConfig || inputs?.sidesConfig) {
        return {
          surveyPoints: inputs?.surveyPointsConfig ? JSON.parse(String(inputs.surveyPointsConfig)) : [],
          sides: inputs?.sidesConfig ? JSON.parse(String(inputs.sidesConfig)) : [],
        };
      }
    } catch {}
    return null;
  }, [inputs]);

  // Compute True 2D/3D Trajectory for ANY structure (Rectangular, L-Shape, Polygonal, or Irregular Survey)
  const layout = useMemo<ComputedLayout>(() => {
    return compute3DWallLayout(bays, surveyData, wallHeightMm, wallSpacingMm, finishType);
  }, [bays, surveyData, wallHeightMm, wallSpacingMm, finishType]);

  const slabCountTiers = useMemo(() => {
    const firstBay = bays[0];
    if (firstBay?.pieces && firstBay.pieces.length > 0) {
      return firstBay.pieces.filter(p => !p.name.toLowerCase().includes("coping")).length;
    }
    return Math.max(1, Math.round(wallHeightMm / 600));
  }, [bays, wallHeightMm]);

  // Camera Flight Transition Controller
  const startCameraFlight = (newCamPos: THREE.Vector3, newTarget: THREE.Vector3, duration = 750) => {
    if (!cameraRef.current || !controlsRef.current) return;
    flightAnimRef.current = {
      startCam: cameraRef.current.position.clone(),
      endCam: newCamPos,
      startTarget: controlsRef.current.target.clone(),
      endTarget: newTarget,
      startTime: performance.now(),
      duration,
    };
  };

  // Set Camera View with Smooth Animated Swooping
  const applyViewPreset = (view: CameraViewPreset) => {
    setActiveView(view);
    setSelectedSideIdx(null);
    isAutoOrbitRef.current = false;
    setIsAutoOrbit(false);

    if (!cameraRef.current || !controlsRef.current) return;

    const { center, diagonal, width, depth } = layout.bounds;
    const H = wallHeightMm / 1000;
    // Fit distance for 45° vertical FOV with generous framing
    const fitDist = Math.max(35, diagonal * 1.45);

    let newCamPos = new THREE.Vector3();
    let newTarget = new THREE.Vector3();

    switch (view) {
      case "all-sides":
      case "isometric":
        // 1. All Sides (Fit Full View): 45° elevated isometric perspective framing all boundary sides simultaneously
        newCamPos.set(
          center.x + fitDist * 0.72,
          center.y + Math.max(16, fitDist * 0.55),
          center.z + fitDist * 0.72
        );
        newTarget.copy(center);
        break;

      case "aerial":
        // 2. Aerial Drone: High panoramic overhead perspective looking down at entire perimeter
        newCamPos.set(
          center.x + fitDist * 0.15,
          center.y + Math.max(25, fitDist * 0.95),
          center.z + fitDist * 0.6
        );
        newTarget.copy(center);
        break;

      case "elevation":
        // 3. Front Elevation: Architectural perpendicular elevation view of the whole wall perimeter
        newCamPos.set(
          center.x,
          center.y + Math.max(4, H * 1.5),
          center.z + fitDist * 0.95
        );
        newTarget.copy(center);
        break;

      case "eye-level": {
        // 4. Eye-Level: Human perspective on the lawn looking along the boundary run
        const firstNode = layout.nodes[0] || { x: 0, y: 0, z: 0 };
        const secondNode = layout.nodes[1] || { x: 10, y: 0, z: 0 };
        const dir = new THREE.Vector3(secondNode.x - firstNode.x, 0, secondNode.z - firstNode.z).normalize();
        const norm = new THREE.Vector3(-dir.z, 0, dir.x);
        newCamPos.set(firstNode.x + norm.x * 6.0, firstNode.y + 1.75, firstNode.z + norm.z * 6.0);
        newTarget.set(firstNode.x + dir.x * 25, firstNode.y + H * 0.6, firstNode.z + dir.z * 25);
        break;
      }

      case "hero": {
        // 5. Detail Inspection: Close inspection of drain channel / joints or corner post
        const cornerNode = layout.nodes.find(n => n.isCorner) || layout.nodes[0] || { x: 0, y: 0, z: 0 };
        const eyeH = isDrain ? 1.5 : H * 0.9;
        const targetH = isDrain ? -0.2 : H * 0.5;
        newCamPos.set(cornerNode.x + (isDrain ? 3.5 : 5.5), cornerNode.y + eyeH, cornerNode.z + (isDrain ? 4.0 : 6.5));
        newTarget.set(cornerNode.x, cornerNode.y + targetH, cornerNode.z);
        break;
      }
    }

    startCameraFlight(newCamPos, newTarget);
  };

  const focusOnSide = (sideIdx: number) => {
    setSelectedSideIdx(sideIdx);
    setActiveView("elevation");
    isAutoOrbitRef.current = false;
    setIsAutoOrbit(false);

    if (!layout.sidesInfo || !layout.sidesInfo[sideIdx]) return;
    const s = layout.sidesInfo[sideIdx]!;
    const normX = -Math.sin(s.midAngleXZ);
    const normZ = Math.cos(s.midAngleXZ);
    const dist = Math.max(16, s.lengthM * 1.25);

    const newCamPos = new THREE.Vector3(
      s.center.x + normX * dist,
      s.center.y + Math.max(4, (wallHeightMm / 1000) * 1.3),
      s.center.z + normZ * dist
    );
    const newTarget = new THREE.Vector3(s.center.x, s.center.y + (wallHeightMm / 1000) * 0.5, s.center.z);
    startCameraFlight(newCamPos, newTarget);
  };

  // Switch Lighting Atmosphere
  const applyLightingPreset = (preset: LightingPreset) => {
    setActiveLighting(preset);
    if (!sceneRef.current || !lightsGroupRef.current) return;

    const group = lightsGroupRef.current;
    group.clear();

    if (preset === "daylight") {
      sceneRef.current.background = new THREE.Color(0xdbeafe); // Clear sky blue
      sceneRef.current.fog = new THREE.FogExp2(0xdbeafe, 0.003);

      const hemiLight = new THREE.HemisphereLight(0xffffff, 0x166534, 0.95);
      hemiLight.position.set(0, 60, 0);
      group.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfffaed, 1.85);
      sunLight.position.set(60, 80, 50);
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.width = 2048;
      sunLight.shadow.mapSize.height = 2048;
      sunLight.shadow.camera.near = 0.5;
      sunLight.shadow.camera.far = 450;
      sunLight.shadow.camera.left = -150;
      sunLight.shadow.camera.right = 150;
      sunLight.shadow.camera.top = 150;
      sunLight.shadow.camera.bottom = -150;
      sunLight.shadow.bias = -0.0004;
      group.add(sunLight);
    } else if (preset === "sunset") {
      sceneRef.current.background = new THREE.Color(0xfef3c7); // Golden sunset glow
      sceneRef.current.fog = new THREE.FogExp2(0xfde68a, 0.0035);

      const hemiLight = new THREE.HemisphereLight(0xfef08a, 0x14532d, 0.8);
      hemiLight.position.set(0, 60, 0);
      group.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xf97316, 2.2); // Warm rich sunset light
      sunLight.position.set(80, 25, 60);
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.width = 2048;
      sunLight.shadow.mapSize.height = 2048;
      sunLight.shadow.camera.near = 0.5;
      sunLight.shadow.camera.far = 450;
      sunLight.shadow.camera.left = -150;
      sunLight.shadow.camera.right = 150;
      sunLight.shadow.camera.top = 150;
      sunLight.shadow.camera.bottom = -150;
      group.add(sunLight);
    } else {
      // Architectural Studio
      sceneRef.current.background = new THREE.Color(0x0f172a); // Slate-900 studio
      sceneRef.current.fog = new THREE.FogExp2(0x0f172a, 0.0025);

      const hemiLight = new THREE.HemisphereLight(0x94a3b8, 0x020617, 0.95);
      hemiLight.position.set(0, 60, 0);
      group.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
      keyLight.position.set(50, 70, 50);
      keyLight.castShadow = true;
      group.add(keyLight);

      const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.7);
      fillLight.position.set(-50, 40, -40);
      group.add(fillLight);
    }
  };

  // Initialize Three.js Scene
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    // 1. Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // 2. Camera with large far clipping plane
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 30000);
    cameraRef.current = camera;

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.replaceChildren(renderer.domElement);
    rendererRef.current = renderer;

    // 4. Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.02; // Don't flip below terrain
    controls.minDistance = 1.0;
    controls.maxDistance = 30000;
    controlsRef.current = controls;

    // Immediately stop flight tween or tour when user manually drags/interacts
    controls.addEventListener("start", () => {
      flightAnimRef.current = null;
      if (isAutoOrbitRef.current) {
        isAutoOrbitRef.current = false;
        setIsAutoOrbit(false);
      }
    });

    // 5. Lights
    const lightsGroup = new THREE.Group();
    scene.add(lightsGroup);
    lightsGroupRef.current = lightsGroup;
    applyLightingPreset(activeLighting);

    // 6. Build Scene Objects (Precast Drain or Compound Wall)
    buildSceneContent(scene, layout, wallHeightMm, isDrain, {
      widthMm: drainWidthMm,
      depthMm: drainDepthMm,
      wallTMm: drainWallTMm,
      baseTMm: drainBaseTMm,
      hasCover,
    });

    // Initial View Position - Frames ALL sides perfectly
    const { center, diagonal } = layout.bounds;
    const fitDist = Math.max(35, diagonal * 1.45);
    camera.position.set(
      center.x + fitDist * 0.72,
      center.y + Math.max(16, fitDist * 0.55),
      center.z + fitDist * 0.72
    );
    controls.target.copy(center);
    controls.update();

    // Animation Loop (Fluid Camera Swooping Flight + 360° Aerial Tour)
    const animate = () => {
      animationFrameRef.current = requestAnimationFrame(animate);

      if (cameraRef.current && controlsRef.current) {
        if (flightAnimRef.current) {
          const elapsed = performance.now() - flightAnimRef.current.startTime;
          const progress = Math.min(1, elapsed / flightAnimRef.current.duration);
          const ease =
            progress < 0.5
              ? 4 * progress * progress * progress
              : 1 - Math.pow(-2 * progress + 2, 3) / 2;

          cameraRef.current.position.lerpVectors(
            flightAnimRef.current.startCam,
            flightAnimRef.current.endCam,
            ease
          );
          controlsRef.current.target.lerpVectors(
            flightAnimRef.current.startTarget,
            flightAnimRef.current.endTarget,
            ease
          );
          controlsRef.current.update();

          if (progress >= 1) {
            flightAnimRef.current = null;
          }
        } else if (isAutoOrbitRef.current) {
          orbitAngleRef.current += 0.004;
          const orbitR = Math.max(35, diagonal * 1.35);
          const orbitH = center.y + Math.max(22, diagonal * 0.7) + Math.sin(orbitAngleRef.current * 0.7) * 4;

          cameraRef.current.position.x = center.x + Math.cos(orbitAngleRef.current) * orbitR;
          cameraRef.current.position.z = center.z + Math.sin(orbitAngleRef.current) * orbitR;
          cameraRef.current.position.y = orbitH;
          controlsRef.current.target.copy(center);
          controlsRef.current.update();
        } else {
          controlsRef.current.update();
        }
      }

      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };
    animationFrameRef.current = requestAnimationFrame(animate);

    // Resize Handler
    const handleResize = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      renderer.dispose();
      controls.dispose();
    };
  }, [layout, wallHeightMm, isDrain, drainWidthMm, drainDepthMm, drainWallTMm, drainBaseTMm, hasCover]);

  // Handle Fullscreen Toggle
  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  // Generate Standalone Single-File HTML Presentation
  const handleDownloadStandaloneHtml = () => {
    const htmlContent = generateStandaloneHtml({
      projectName,
      clientName,
      wallHeightMm,
      layout,
      concreteGrade,
      finishType,
      slabCountTiers,
      isDrain,
      drainWidthMm,
      drainDepthMm,
    });

    const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-zA-Z0-9_-]/g, "_")}_3D_Showcase.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Downloaded Standalone 3D HTML Presentation! Sales team can open this offline on any browser.");
  };

  // Copy Public Showcase Link
  const handleCopyPublicLink = () => {
    const sharePayload = {
      project_name: projectName,
      customer_name: clientName,
      height: wallHeightMm,
      length: layout.totalLengthM * 1000,
      spacing: wallSpacingMm,
      grade: concreteGrade,
      finish: finishType,
      baysCount: bays.length,
      baysConfig: JSON.stringify(bays),
      isDrain,
    };

    const encoded = encodeURIComponent(btoa(JSON.stringify(sharePayload)));
    const publicUrl = `${window.location.origin}/showcase-3d?data=${encoded}`;

    navigator.clipboard.writeText(publicUrl).then(() => {
      setCopiedLink(true);
      toast.success("Copied Public 3D Showcase Link! Anyone can open this link without logging in.");
      setTimeout(() => setCopiedLink(false), 3000);
    });
  };

  // WhatsApp Share
  const handleWhatsAppShare = () => {
    const sharePayload = {
      project_name: projectName,
      customer_name: clientName,
      height: wallHeightMm,
      length: layout.totalLengthM * 1000,
      spacing: wallSpacingMm,
      grade: concreteGrade,
      finish: finishType,
      baysCount: bays.length,
      baysConfig: JSON.stringify(bays),
      isDrain,
    };
    const encoded = encodeURIComponent(btoa(JSON.stringify(sharePayload)));
    const publicUrl = `${window.location.origin}/showcase-3d?data=${encoded}`;

    const text = encodeURIComponent(
      isDrain
        ? `Hello ${clientName},\n\nHere is your official interactive 3D Precast Drain run layout for *${projectName}*:\n` +
          `📏 Total Drainage Run: ${layout.totalLengthM} m\n` +
          `💧 Depth: ${(drainDepthMm / 1000).toFixed(2)} m (${drainWidthMm}mm Width)\n` +
          `🏗️ Total Precast Units: ${layout.segments.length} Units (${concreteGrade} concrete)\n\n` +
          `👉 View Interactive 3D Model (No login needed):\n${publicUrl}`
        : `Hello ${clientName},\n\nHere is your official interactive 3D Precast Compound Wall layout for *${projectName}*:\n` +
          `📏 Total Boundary Run: ${layout.totalLengthM} m\n` +
          `🧱 Height: ${(wallHeightMm / 1000).toFixed(2)} m (${slabCountTiers} slab tiers)\n` +
          `🏗️ Total Bays: ${bays.length} bays (${concreteGrade} concrete)\n\n` +
          `👉 View Interactive 3D Model (No login needed):\n${publicUrl}`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, "_blank");
  };

  return (
    <div className={`relative flex flex-col w-full h-[calc(100vh-13rem)] min-h-[580px] rounded-xl overflow-hidden border border-border bg-slate-950 ${className}`}>
      {/* 3D Canvas Viewport */}
      <div ref={containerRef} className="relative flex-1 w-full h-full cursor-grab active:cursor-grabbing select-none" />

      {/* TOP FLOATING STATUS BAR (Clean, non-editable, executive presentation) */}
      <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2.5 pointer-events-none">
        {/* Project & Client Identity Card */}
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-900/85 backdrop-blur-md px-3.5 py-2 text-white shadow-xl pointer-events-auto">
          <div className="grid size-8 place-items-center rounded-lg bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30">
            <Sparkles className="size-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold tracking-tight text-white">{projectName}</h4>
              <span className="rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.2 font-mono text-[9px] font-bold">
                {isDrain ? "PRECAST DRAIN 3D SHOWCASE" : "REAL TOPOGRAPHY 3D SHOWCASE"}
              </span>
            </div>
            <p className="text-[10px] text-slate-300 font-medium flex items-center gap-1.5">
              Client: <span className="text-white font-semibold">{clientName}</span> · <span className="text-emerald-400 font-mono">🖱️ Drag to Orbit 360° · Right-drag to Pan · Scroll to Zoom</span>
            </p>
          </div>
        </div>

        {/* Action Controls: Share, Fullscreen */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <Button
            size="sm"
            onClick={() => setShareModalOpen(true)}
            className="h-8 gap-1.5 px-3 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg cursor-pointer border border-emerald-400/30"
          >
            <Share2 className="size-3.5" /> Share 3D Showcase
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleDownloadStandaloneHtml}
            className="h-8 gap-1.5 px-2.5 text-xs font-semibold bg-slate-900/80 hover:bg-slate-800 text-white border-white/15 backdrop-blur-md cursor-pointer"
            title="Download offline self-contained HTML presentation file"
          >
            <Download className="size-3.5 text-emerald-400" /> HTML
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={toggleFullscreen}
            className="h-8 size-8 p-0 text-white bg-slate-900/80 hover:bg-slate-800 border-white/15 backdrop-blur-md cursor-pointer"
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Presentation"}
          >
            {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </Button>
        </div>
      </div>

      {/* BOTTOM FLOATING CONTROLS: Camera View Angle Presets & Atmosphere Lighting */}
      <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Left: Quick Specifications Summary Badge */}
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-900/85 backdrop-blur-md px-3 py-1.5 text-white shadow-xl pointer-events-auto font-mono text-[11px]">
          <span className="text-emerald-400 font-bold">{layout.totalLengthM} m Run</span>
          <span className="text-slate-500">·</span>
          {isDrain ? (
            <>
              <span>{(drainDepthMm / 1000).toFixed(2)} m Depth ({drainWidthMm}mm W)</span>
              <span className="text-slate-500">·</span>
              <span>{layout.segments.length} Precast Units</span>
            </>
          ) : (
            <>
              <span>{(wallHeightMm / 1000).toFixed(2)} m Height ({slabCountTiers} Tiers)</span>
              <span className="text-slate-500">·</span>
              <span>{layout.segments.length} Bays</span>
            </>
          )}
          <span className="text-slate-500">·</span>
          <span className="text-sky-300 font-semibold">{concreteGrade}</span>
          {layout.hasSurveyElevation && (
            <>
              <span className="text-slate-500">·</span>
              <span className="text-amber-400 font-bold">Terrain Levels Active</span>
            </>
          )}
        </div>

        {/* Center/Right: Camera Views, Side Views & Atmosphere Selector */}
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
          {/* Side Selector (If multiple sides exist) */}
          {layout.sidesInfo && layout.sidesInfo.length > 1 && (
            <div className="flex items-center gap-0.5 rounded-xl border border-white/10 bg-slate-900/85 backdrop-blur-md p-1 shadow-xl text-white">
              <span className="text-[10px] font-bold text-slate-400 px-1.5 select-none font-mono">
                Sides ({layout.sidesInfo.length}):
              </span>
              <button
                type="button"
                onClick={() => applyViewPreset("all-sides")}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-all cursor-pointer ${
                  selectedSideIdx === null && activeView === "all-sides"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:text-white hover:bg-white/5"
                }`}
                title="View all boundary sides together in full screen"
              >
                All Sides
              </button>
              {layout.sidesInfo.map((s, idx) => (
                <button
                  key={`side-btn-${idx}`}
                  type="button"
                  onClick={() => focusOnSide(idx)}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-all cursor-pointer ${
                    selectedSideIdx === idx
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                  title={`Focus on ${s.name}`}
                >
                  Side {idx + 1}
                </button>
              ))}
            </div>
          )}

          {/* Camera View Presets */}
          <div className="flex items-center gap-0.5 rounded-xl border border-white/10 bg-slate-900/85 backdrop-blur-md p-1 shadow-xl text-white">
            <button
              type="button"
              onClick={() => applyViewPreset("all-sides")}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                activeView === "all-sides" && selectedSideIdx === null && !isAutoOrbit
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
              title="Full 3D Overview of all perimeter sides"
            >
              <Maximize2 className="size-3" /> All Sides (Fit)
            </button>
            <button
              type="button"
              onClick={() => applyViewPreset("aerial")}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                activeView === "aerial" && selectedSideIdx === null && !isAutoOrbit
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
              title="High panoramic aerial drone perspective over the entire plot"
            >
              <Compass className="size-3" /> Aerial Drone
            </button>
            <button
              type="button"
              onClick={() => applyViewPreset("elevation")}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                activeView === "elevation" && selectedSideIdx === null && !isAutoOrbit
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
              title="Straight-on architectural elevation of the full wall run"
            >
              <Building className="size-3" /> Elevation
            </button>
            <button
              type="button"
              onClick={() => applyViewPreset("eye-level")}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                activeView === "eye-level" && selectedSideIdx === null && !isAutoOrbit
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
              title="Human 1.7m eye-level walkthrough perspective"
            >
              <Eye className="size-3" /> Walkthrough
            </button>
            <button
              type="button"
              onClick={() => applyViewPreset("hero")}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                activeView === "hero" && selectedSideIdx === null && !isAutoOrbit
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
              title="Close inspection of corner post, joints & coping cap"
            >
              <Trees className="size-3" /> Detail View
            </button>
            <button
              type="button"
              onClick={() => {
                const nextState = !isAutoOrbit;
                isAutoOrbitRef.current = nextState;
                setIsAutoOrbit(nextState);
                if (nextState) {
                  flightAnimRef.current = null;
                  setSelectedSideIdx(null);
                  toast.info("Continuous 360° Aerial Tour active: orbiting site smoothly");
                }
              }}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                isAutoOrbit
                  ? "bg-sky-600 text-white shadow-sm animate-pulse"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
              title="Continuous 360° cinematic aerial flyaround"
            >
              <RotateCw className={`size-3 ${isAutoOrbit ? "animate-spin" : ""}`} /> {isAutoOrbit ? "Stop Tour" : "Play Tour"}
            </button>
          </div>

          {/* Atmosphere Lighting Toggle */}
          <div className="flex items-center gap-0.5 rounded-xl border border-white/10 bg-slate-900/85 backdrop-blur-md p-1 shadow-xl text-white">
            <button
              type="button"
              onClick={() => applyLightingPreset("daylight")}
              className={`rounded-lg p-1.5 transition-all cursor-pointer ${
                activeLighting === "daylight" ? "bg-amber-500/30 text-amber-300" : "text-slate-400 hover:text-white"
              }`}
              title="Bright Clear Sunlight"
            >
              <Sun className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyLightingPreset("sunset")}
              className={`rounded-lg p-1.5 transition-all cursor-pointer ${
                activeLighting === "sunset" ? "bg-orange-500/30 text-orange-300" : "text-slate-400 hover:text-white"
              }`}
              title="Golden Hour Sunset"
            >
              <Sunset className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyLightingPreset("studio")}
              className={`rounded-lg p-1.5 transition-all cursor-pointer ${
                activeLighting === "studio" ? "bg-blue-500/30 text-blue-300" : "text-slate-400 hover:text-white"
              }`}
              title="Architectural Dark Studio"
            >
              <Camera className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* SHARE MODAL DIALOG */}
      {shareModalOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-md rounded-2xl border border-white/15 bg-slate-900 p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="grid size-7 place-items-center rounded-lg bg-emerald-500/20 text-emerald-400">
                  <Share2 className="size-4" />
                </div>
                <h3 className="font-bold text-sm text-white">Share 3D Client Showcase</h3>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <p className="text-slate-300 mb-2">
                  Send this interactive 3D layout to your client or sales team. They can view, rotate, and inspect all details on any device <strong className="text-emerald-400">without logging in</strong>.
                </p>
              </div>

              {/* Option 1: Direct Web Link */}
              <div className="rounded-xl border border-white/10 bg-slate-950 p-3 space-y-2">
                <span className="font-semibold text-slate-300 block">1. Public Web Link (No Login Needed)</span>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={`${window.location.origin}/showcase-3d?project=${encodeURIComponent(projectName)}`}
                    className="flex-1 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 truncate"
                  />
                  <Button
                    size="sm"
                    onClick={handleCopyPublicLink}
                    className="h-7 text-xs font-bold gap-1 bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shrink-0"
                  >
                    {copiedLink ? <Check className="size-3" /> : <Copy className="size-3" />}
                    {copiedLink ? "Copied" : "Copy Link"}
                  </Button>
                </div>
              </div>

              {/* Option 2: Standalone Offline HTML File */}
              <div className="rounded-xl border border-white/10 bg-slate-950 p-3 flex items-center justify-between gap-3">
                <div>
                  <span className="font-semibold text-slate-300 block">2. Standalone HTML File</span>
                  <p className="text-[10.5px] text-slate-400">Single self-contained file. Opens in any browser offline.</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleDownloadStandaloneHtml}
                  className="h-7 text-xs font-semibold gap-1 bg-slate-800 hover:bg-slate-700 text-white border-white/15 cursor-pointer shrink-0"
                >
                  <Download className="size-3 text-emerald-400" /> Download .html
                </Button>
              </div>

              {/* Option 3: WhatsApp Share */}
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/30 p-3 flex items-center justify-between gap-3">
                <div>
                  <span className="font-semibold text-emerald-300 block">3. Send via WhatsApp</span>
                  <p className="text-[10.5px] text-emerald-400/80">Opens WhatsApp with project summary and link.</p>
                </div>
                <Button
                  size="sm"
                  onClick={handleWhatsAppShare}
                  className="h-7 text-xs font-bold gap-1 bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shrink-0"
                >
                  <ExternalLink className="size-3" /> WhatsApp
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 3D WALL TRAJECTORY COMPUTATION (Supports Rectangular, L-Shape, Irregular Loops)
// ============================================================================
function compute3DWallLayout(
  bays: BaySpec[],
  surveyData: { surveyPoints?: TopoSurveyPoint[]; sides?: BoundarySideSpec[] } | null,
  wallHeightMm: number,
  defaultSpacingMm: number,
  finishType: string
): ComputedLayout {
  const nodes: WallNode[] = [];
  const segments: WallSegment[] = [];

  const surveyPoints = surveyData?.surveyPoints;
  const sides = surveyData?.sides;

  const sidesInfo: SideInfo[] = [];
  let hasSurveyElevation = false;

  // STRATEGY 1: FROM SIDES (Boundary Sides with length, turn angle, RL, and ground delta)
  if (sides && sides.length > 0) {
    let curX = 0;
    let curZ = 0;
    let headingDeg = 0;
    let baseRL = Math.min(...sides.map(s => s.startRLM));

    let bayCounter = 0;
    sides.forEach((side, sIdx) => {
      const sideStartNodeIdx = nodes.length > 0 ? nodes.length - 1 : 0;
      const sideL = side.lengthM;
      const S = side.standardSlabM || 7.0;
      const numStd = Math.floor(sideL / S);
      const remainder = Number((sideL - numStd * S).toFixed(2));

      const bayLengths: number[] = [];
      for (let i = 0; i < numStd; i++) bayLengths.push(S);
      if (remainder > 0.05) bayLengths.push(remainder);

      const totalBaysInSide = bayLengths.length;

      bayLengths.forEach((bLen, bIdx) => {
        const isLastInSide = bIdx === totalBaysInSide - 1;
        const stepRatio = totalBaysInSide > 1 ? bIdx / (totalBaysInSide - 1) : 1;
        const groundDeltaM = (side.groundDeltaMm * stepRatio) / 1000;
        const curY = (side.startRLM + groundDeltaM) - baseRL;

        if (side.groundDeltaMm !== 0) hasSurveyElevation = true;

        if (nodes.length === 0) {
          nodes.push({
            x: curX,
            z: curZ,
            y: curY,
            turnAngleDeg: 0,
            headingDeg,
            isCorner: false,
            bayIndex: bayCounter,
          });
        }

        const rad = (headingDeg * Math.PI) / 180;
        const nextX = curX + Math.cos(rad) * bLen;
        const nextZ = curZ + Math.sin(rad) * bLen;
        const nextStepRatio = totalBaysInSide > 1 ? (bIdx + 1) / totalBaysInSide : 1;
        const nextDeltaM = (side.groundDeltaMm * nextStepRatio) / 1000;
        const nextY = (side.startRLM + nextDeltaM) - baseRL;

        const nextNode: WallNode = {
          x: nextX,
          z: nextZ,
          y: nextY,
          turnAngleDeg: isLastInSide ? side.turnAngleDeg : 0,
          headingDeg,
          isCorner: isLastInSide && Math.abs(side.turnAngleDeg) > 25,
          bayIndex: bayCounter + 1,
        };
        nodes.push(nextNode);

        const startNode = nodes[nodes.length - 2]!;
        segments.push({
          bayIndex: bayCounter,
          startNode,
          endNode: nextNode,
          lengthM: bLen,
          angleXZ: rad,
          midX: (startNode.x + nextNode.x) * 0.5,
          midZ: (startNode.z + nextNode.z) * 0.5,
          midY: (startNode.y + nextNode.y) * 0.5,
          hasCoping: finishType === "Coping cap",
          tierCount: Math.max(1, Math.round(wallHeightMm / 600)),
          isCustom: Math.abs(bLen - S) > 0.05,
          hasRetaining: Math.abs(side.groundDeltaMm) > 250,
        });

        curX = nextX;
        curZ = nextZ;
        bayCounter++;

        if (isLastInSide) {
          headingDeg += side.turnAngleDeg;
        }
      });

      const startNode = nodes[sideStartNodeIdx] || nodes[0]!;
      const endNode = nodes[nodes.length - 1]!;
      sidesInfo.push({
        index: sIdx,
        name: side.name || `Side ${sIdx + 1} (${side.lengthM}m)`,
        lengthM: side.lengthM,
        center: new THREE.Vector3((startNode.x + endNode.x) * 0.5, (startNode.y + endNode.y) * 0.5, (startNode.z + endNode.z) * 0.5),
        midAngleXZ: (headingDeg * Math.PI) / 180,
      });
    });
  }
  // STRATEGY 2: FROM BAYS CONFIG (Bays with angle turns and ground deltas)
  else if (bays && bays.length > 0) {
    let curX = 0;
    let curZ = 0;
    let curY = 0;
    let headingDeg = 0;

    nodes.push({
      x: curX,
      z: curZ,
      y: curY,
      turnAngleDeg: 0,
      headingDeg: 0,
      isCorner: false,
      bayIndex: 0,
    });

    let curSideStartNode = nodes[0]!;
    let curSideLen = 0;
    let curSideIdx = 0;

    bays.forEach((bay, bIdx) => {
      const bLen = (bay.length || defaultSpacingMm) / 1000;
      const turnDeg = bay.angle !== undefined ? bay.angle : bay.turn === "left" ? 90 : bay.turn === "right" ? -90 : 0;
      const groundDeltaM = (bay.groundDelta || 0) / 1000;
      if (groundDeltaM !== 0) hasSurveyElevation = true;

      const rad = (headingDeg * Math.PI) / 180;
      const nextX = curX + Math.cos(rad) * bLen;
      const nextZ = curZ + Math.sin(rad) * bLen;
      const nextY = curY + groundDeltaM;

      const isCornerBay = Math.abs(turnDeg) > 25;
      const nextNode: WallNode = {
        x: nextX,
        z: nextZ,
        y: nextY,
        turnAngleDeg: turnDeg,
        headingDeg,
        isCorner: isCornerBay,
        bayIndex: bIdx + 1,
      };
      nodes.push(nextNode);

      const startNode = nodes[nodes.length - 2]!;
      segments.push({
        bayIndex: bIdx,
        startNode,
        endNode: nextNode,
        lengthM: bLen,
        angleXZ: rad,
        midX: (startNode.x + nextNode.x) * 0.5,
        midZ: (startNode.z + nextNode.z) * 0.5,
        midY: (startNode.y + nextNode.y) * 0.5,
        hasCoping: Boolean(bay.hasCoping),
        tierCount: bay.wallTiers || Math.max(1, Math.round(wallHeightMm / 600)),
        isCustom: Boolean((bay as any).isCustom || (bay.pieces && bay.pieces.some(p => p.isCustom))),
        hasRetaining: Boolean(bay.hasRetaining || Math.abs(groundDeltaM) > 0.25),
      });

      curSideLen += bLen;
      if (isCornerBay || bIdx === bays.length - 1) {
        sidesInfo.push({
          index: curSideIdx,
          name: `Side ${curSideIdx + 1} (${curSideLen.toFixed(1)}m)`,
          lengthM: Number(curSideLen.toFixed(1)),
          center: new THREE.Vector3((curSideStartNode.x + nextNode.x) * 0.5, (curSideStartNode.y + nextNode.y) * 0.5, (curSideStartNode.z + nextNode.z) * 0.5),
          midAngleXZ: rad,
        });
        curSideIdx++;
        curSideLen = 0;
        curSideStartNode = nextNode;
      }

      curX = nextX;
      curZ = nextZ;
      curY = nextY;
      headingDeg += turnDeg;
    });
  }
  // STRATEGY 3: FALLBACK FROM SURVEY PEGS (Divided into standard 7m bays)
  else if (surveyPoints && surveyPoints.length >= 2) {
    hasSurveyElevation = true;
    const minE = Math.min(...surveyPoints.map(p => p.easting));
    const minN = Math.min(...surveyPoints.map(p => p.northing));
    const minGL = Math.min(...surveyPoints.map(p => p.groundLevelM));

    const ptList = [...surveyPoints];
    // If not closed and at least 3 points, close the loop
    if (ptList.length >= 3) {
      const first = ptList[0]!;
      const last = ptList[ptList.length - 1]!;
      if (Math.hypot(first.easting - last.easting, first.northing - last.northing) > 2) {
        ptList.push({ ...first, pointNo: `${first.pointNo}-close` });
      }
    }

    let bayCounter = 0;
    for (let i = 0; i < ptList.length - 1; i++) {
      const p1 = ptList[i]!;
      const p2 = ptList[i + 1]!;
      const startX = p1.easting - minE;
      const startZ = -(p1.northing - minN);
      const startY = p1.groundLevelM - minGL;

      const endX = p2.easting - minE;
      const endZ = -(p2.northing - minN);
      const endY = p2.groundLevelM - minGL;

      const dx = endX - startX;
      const dz = endZ - startZ;
      const spanM = Math.hypot(dx, dz) || 7.0;
      const numBays = Math.max(1, Math.round(spanM / 7.0));
      const bayLen = spanM / numBays;
      const angleXZ = Math.atan2(dz, dx);

      const sideStartNodeIdx = nodes.length > 0 ? nodes.length - 1 : 0;

      for (let b = 0; b < numBays; b++) {
        const t0 = b / numBays;
        const t1 = (b + 1) / numBays;

        const x0 = startX + dx * t0;
        const z0 = startZ + dz * t0;
        const y0 = startY + (endY - startY) * t0;

        const x1 = startX + dx * t1;
        const z1 = startZ + dz * t1;
        const y1 = startY + (endY - startY) * t1;

        if (nodes.length === 0) {
          nodes.push({
            x: x0,
            z: z0,
            y: y0,
            turnAngleDeg: 0,
            headingDeg: (angleXZ * 180) / Math.PI,
            isCorner: false,
            bayIndex: bayCounter,
          });
        }

        const nextNode: WallNode = {
          x: x1,
          z: z1,
          y: y1,
          turnAngleDeg: b === numBays - 1 ? (p2.turnAngleDeg || 0) : 0,
          headingDeg: (angleXZ * 180) / Math.PI,
          isCorner: b === numBays - 1,
          bayIndex: bayCounter + 1,
        };
        nodes.push(nextNode);

        const startNode = nodes[nodes.length - 2]!;
        segments.push({
          bayIndex: bayCounter,
          startNode,
          endNode: nextNode,
          lengthM: Number(bayLen.toFixed(2)),
          angleXZ,
          midX: (startNode.x + nextNode.x) * 0.5,
          midZ: (startNode.z + nextNode.z) * 0.5,
          midY: (startNode.y + nextNode.y) * 0.5,
          hasCoping: finishType === "Coping cap",
          tierCount: Math.max(1, Math.round(wallHeightMm / 600)),
          isCustom: false,
          hasRetaining: Math.abs(endY - startY) > 0.3,
        });

        bayCounter++;
      }

      const startNode = nodes[sideStartNodeIdx] || nodes[0]!;
      const endNode = nodes[nodes.length - 1]!;
      sidesInfo.push({
        index: i,
        name: `Side ${i + 1} (${p1.pointNo} → ${p2.pointNo})`,
        lengthM: Number(spanM.toFixed(1)),
        center: new THREE.Vector3((startNode.x + endNode.x) * 0.5, (startNode.y + endNode.y) * 0.5, (startNode.z + endNode.z) * 0.5),
        midAngleXZ: angleXZ,
      });
    }
  }

  // Compute Bounding Box of the Entire Structure
  const allX = nodes.map(n => n.x);
  const allZ = nodes.map(n => n.z);
  const allY = nodes.map(n => n.y);

  const minX = Math.min(...allX);
  const maxX = Math.max(...allX);
  const minZ = Math.min(...allZ);
  const maxZ = Math.max(...allZ);
  const minY = Math.min(...allY);
  const maxY = Math.max(...allY);

  const width = Math.max(10, maxX - minX);
  const depth = Math.max(10, maxZ - minZ);
  const heightRange = Math.max(2, maxY - minY);
  const diagonal = Math.hypot(width, depth, heightRange);

  const center = new THREE.Vector3(
    (minX + maxX) * 0.5,
    (minY + maxY) * 0.5,
    (minZ + maxZ) * 0.5
  );

  const totalLengthM = Number(segments.reduce((acc, s) => acc + s.lengthM, 0).toFixed(1));

  return {
    nodes,
    segments,
    bounds: { minX, maxX, minZ, maxZ, minY, maxY, center, diagonal, width, depth, heightRange },
    totalLengthM,
    hasSurveyElevation,
    sidesInfo,
  };
}

// ============================================================================
// 3D SCENE BUILDER: Real Topography Terrain, Wall in True Shape, Low Bushes ONLY
// ============================================================================
function buildSceneContent(
  scene: THREE.Scene,
  layout: ComputedLayout,
  wallHeightMm: number,
  isDrain = false,
  drainParams: { widthMm: number; depthMm: number; wallTMm: number; baseTMm: number; hasCover: boolean } = {
    widthMm: 1000,
    depthMm: 1200,
    wallTMm: 150,
    baseTMm: 150,
    hasCover: true,
  }
) {
  const wallH = wallHeightMm / 1000;
  const { bounds, nodes, segments } = layout;

  // 1. DYNAMIC TOPOGRAPHY TERRAIN (Accurately slopes with up/down survey elevations)
  const margin = Math.max(30, bounds.diagonal * 0.35);
  const terrainW = bounds.width + margin * 2;
  const terrainD = bounds.depth + margin * 2;

  const segsX = 96;
  const segsZ = 96;
  const terrainGeo = new THREE.PlaneGeometry(terrainW, terrainD, segsX, segsZ);
  terrainGeo.rotateX(-Math.PI / 2);

  // Deform terrain vertices to match the actual up/down topography ground levels
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);

    const wx = bounds.center.x + vx;
    const wz = bounds.center.z + vz;

    let totalWeight = 0;
    let weightedY = 0;

    for (let k = 0; k < nodes.length; k++) {
      const node = nodes[k]!;
      const d = Math.hypot(wx - node.x, wz - node.z);
      const w = 1 / Math.pow(Math.max(1.5, d), 1.8);
      weightedY += node.y * w;
      totalWeight += w;
    }

    const groundLevelY = totalWeight > 0 ? weightedY / totalWeight : 0;
    
    // For drain infrastructure: carve a trench corridor along the trajectory
    if (isDrain) {
      let minDistToDrain = Infinity;
      let nearestSegY = groundLevelY;
      for (let s = 0; s < segments.length; s++) {
        const seg = segments[s]!;
        const ax = seg.startNode.x, az = seg.startNode.z;
        const bx = seg.endNode.x, bz = seg.endNode.z;
        const abx = bx - ax, abz = bz - az;
        const abLenSq = abx * abx + abz * abz;
        let t = abLenSq > 0 ? ((wx - ax) * abx + (wz - az) * abz) / abLenSq : 0;
        t = Math.max(0, Math.min(1, t));
        const projX = ax + t * abx;
        const projZ = az + t * abz;
        const d = Math.hypot(wx - projX, wz - projZ);
        if (d < minDistToDrain) {
          minDistToDrain = d;
          nearestSegY = seg.startNode.y + t * (seg.endNode.y - seg.startNode.y);
        }
      }

      // Smooth trench berm: carve excavation corridor along drain trajectory
      const vOuterWLocal = (drainParams.widthMm / 1000 + 2 * drainParams.wallTMm / 1000);
      const siteSpanLocal = Math.max(30, bounds.diagonal);
      const minVisW = Math.max(vOuterWLocal, Math.min(siteSpanLocal * 0.025, 5.0));
      const vScale = Math.max(1.0, minVisW / vOuterWLocal);
      const scaledOuterW = vOuterWLocal * vScale;
      const scaledTotalDepth = (drainParams.depthMm / 1000 + drainParams.baseTMm / 1000) * Math.max(1.0, vScale * 0.65);
      const trenchHalfW = scaledOuterW * 0.5 + 0.35 * vScale;
      const falloffW = trenchHalfW + 2.5 * vScale; // smooth gradient transition

      if (minDistToDrain <= trenchHalfW) {
        // DIRECTLY INSIDE TRENCH CORRIDOR: Carve terrain down to bedding level so drain is 100% exposed!
        const finalY = nearestSegY - scaledTotalDepth * 0.45;
        posAttr.setY(i, finalY);
      } else if (minDistToDrain < falloffW) {
        // SMOOTH TRENCH BERM SLOPE: Blend from trench shoulder level up to surrounding terrain
        const alpha = (minDistToDrain - trenchHalfW) / (falloffW - trenchHalfW);
        const easeAlpha = alpha * alpha * (3 - 2 * alpha);
        const surroundingGround = groundLevelY + (Math.sin(wx * 0.035) * 0.45 + Math.cos(wz * 0.04) * 0.35) * easeAlpha;
        const trenchLipY = nearestSegY - 0.04; // Sits 40mm below drain top cover
        const finalY = (1 - easeAlpha) * trenchLipY + easeAlpha * surroundingGround;
        posAttr.setY(i, finalY);
      } else {
        // OUTSIDE DRAIN CORRIDOR: Normal rolling landscape
        const naturalSlope = Math.sin(wx * 0.035) * 0.45 + Math.cos(wz * 0.04) * 0.35;
        const finalY = groundLevelY + naturalSlope;
        posAttr.setY(i, finalY);
      }
    } else {
      const naturalSlope = Math.sin(wx * 0.035) * 0.45 + Math.cos(wz * 0.04) * 0.35;
      const finalY = groundLevelY + naturalSlope;
      posAttr.setY(i, finalY);
    }
  }
  terrainGeo.computeVertexNormals();

  // Vibrant, architectural lawn grass material
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0x2e7d32, // Natural rich emerald green
    roughness: 0.85,
    metalness: 0.04,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, grassMat);
  terrainMesh.position.set(bounds.center.x, -0.05, bounds.center.z);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // Earth / Soil foundation base skirt beneath the terrain
  const soilGeo = new THREE.BoxGeometry(terrainW, 3, terrainD);
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.95 });
  const soilMesh = new THREE.Mesh(soilGeo, soilMat);
  soilMesh.position.set(bounds.center.x, bounds.minY - 1.6, bounds.center.z);
  scene.add(soilMesh);

  if (isDrain) {
    // =========================================================================
    // 3D PRECAST U-DRAIN INFRASTRUCTURE MODEL
    // =========================================================================
    const widthM = drainParams.widthMm / 1000;
    const depthM = drainParams.depthMm / 1000;
    const wallTM = drainParams.wallTMm / 1000;
    const baseTM = drainParams.baseTMm / 1000;
    const outerWidthM = widthM + 2 * wallTM;
    const totalDepthM = depthM + baseTM;
    const coverTM = Math.max(0.10, (drainParams.widthMm > 900 ? 0.15 : 0.10));

    // Visual scale factor: for large sites (>50m), scale the drain cross-section
    // so it's clearly visible from aerial views. Min visual outer width = 3m.
    const siteSpan = bounds.diagonal;
    const minVisualWidth = Math.max(outerWidthM, Math.min(siteSpan * 0.025, 5.0));
    const visualScale = Math.max(1.0, minVisualWidth / outerWidthM);
    const vWidthM = widthM * visualScale;
    const vWallTM = wallTM * visualScale;
    const vOuterW = vWidthM + 2 * vWallTM;
    const vDepthM = depthM * Math.max(1.0, visualScale * 0.65);
    const vBaseTM = baseTM * Math.max(1.0, visualScale * 0.65);
    const vTotalDepthM = vDepthM + vBaseTM;
    const vCoverTM = coverTM * Math.max(1.0, visualScale * 0.5);

    // Precast concrete materials
    const concreteDrainMat = new THREE.MeshStandardMaterial({
      color: 0xb0bec5,
      roughness: 0.45,
      metalness: 0.08,
    });
    const innerChannelMat = new THREE.MeshStandardMaterial({
      color: 0x90a4ae,
      roughness: 0.5,
      metalness: 0.06,
    });
    const coverSlabMat = new THREE.MeshStandardMaterial({
      color: 0xcfd8dc,
      roughness: 0.4,
      metalness: 0.08,
    });
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0288d1,
      roughness: 0.05,
      metalness: 0.2,
      transparent: true,
      opacity: 0.65,
    });
    const beddingPccMat = new THREE.MeshStandardMaterial({
      color: 0x78909c,
      roughness: 0.85,
      metalness: 0.05,
    });
    const trenchWallMat = new THREE.MeshStandardMaterial({
      color: 0x5d4037,
      roughness: 0.95,
      metalness: 0.0,
    });
    const manholeMat = new THREE.MeshStandardMaterial({
      color: 0x546e7a,
      roughness: 0.5,
      metalness: 0.1,
    });
    const castIronCoverMat = new THREE.MeshStandardMaterial({
      color: 0x263238,
      roughness: 0.35,
      metalness: 0.75,
    });
    const edgeLineMat = new THREE.LineBasicMaterial({
      color: 0x37474f,
      linewidth: 1,
    });

    // 2. Precast Inspection Catchpit Chambers (start, end, and direction changes)
    nodes.forEach((node, nIdx) => {
      const isStartOrEnd = nIdx === 0 || nIdx === nodes.length - 1;
      const isDeflectionCorner = node.isCorner || Math.abs(node.turnAngleDeg) > 15;
      if (!isStartOrEnd && !isDeflectionCorner) return;

      const pitW = vOuterW + 0.5 * visualScale;
      const pitD = vOuterW + 0.5 * visualScale;
      const pitH = vTotalDepthM + 0.3 * visualScale;

      // Precast Inspection Catchpit Chamber
      const pitGeo = new THREE.BoxGeometry(pitW, pitH, pitD);
      const pitMesh = new THREE.Mesh(pitGeo, manholeMat);
      pitMesh.position.set(node.x, node.y - pitH * 0.5 + 0.08, node.z);
      pitMesh.castShadow = true;
      pitMesh.receiveShadow = true;
      scene.add(pitMesh);

      // Cast Iron Manhole Cover / Grate Frame at Ground Level
      const mhCoverGeo = new THREE.BoxGeometry(pitW * 0.8, 0.08, pitD * 0.8);
      const mhCoverMesh = new THREE.Mesh(mhCoverGeo, castIronCoverMat);
      mhCoverMesh.position.set(node.x, node.y + 0.10, node.z);
      mhCoverMesh.castShadow = true;
      scene.add(mhCoverMesh);

      // PCC Bedding under the pit
      const pitPccGeo = new THREE.BoxGeometry(pitW + 0.4, 0.20, pitD + 0.4);
      const pitPccMesh = new THREE.Mesh(pitPccGeo, beddingPccMat);
      pitPccMesh.position.set(node.x, node.y - pitH - 0.10, node.z);
      pitPccMesh.receiveShadow = true;
      scene.add(pitPccMesh);
    });

    // 3. Precast U-Channel Modular Infrastructure along each segment
    segments.forEach(seg => {
      const spanM = seg.lengthM;
      if (spanM <= 0.01) return;

      // Group per segment: rotation around midpoint for correct alignment
      const segGroup = new THREE.Group();
      segGroup.position.set(seg.midX, seg.midY, seg.midZ);
      segGroup.rotation.y = -seg.angleXZ;

      // 3.0 Excavation trench walls (earth-colored sides visible from above)
      const trenchExtraW = 0.4 * visualScale;
      const trenchW = vOuterW + trenchExtraW * 2;
      const trenchH = vTotalDepthM + 0.15;
      // Left trench wall
      const trenchLGeo = new THREE.BoxGeometry(spanM, trenchH, trenchExtraW);
      const trenchLMesh = new THREE.Mesh(trenchLGeo, trenchWallMat);
      trenchLMesh.position.set(0, -trenchH * 0.5, -(vOuterW * 0.5 + trenchExtraW * 0.5));
      trenchLMesh.receiveShadow = true;
      segGroup.add(trenchLMesh);
      // Right trench wall
      const trenchRMesh = new THREE.Mesh(trenchLGeo, trenchWallMat);
      trenchRMesh.position.set(0, -trenchH * 0.5, vOuterW * 0.5 + trenchExtraW * 0.5);
      trenchRMesh.receiveShadow = true;
      segGroup.add(trenchRMesh);

      // 3.1 PCC Bedding underneath the U-Drain
      const pccGeo = new THREE.BoxGeometry(spanM, 0.15 * Math.max(1, visualScale * 0.5), trenchW);
      const pccMesh = new THREE.Mesh(pccGeo, beddingPccMat);
      pccMesh.position.set(0, -vTotalDepthM - 0.075, 0);
      pccMesh.receiveShadow = true;
      segGroup.add(pccMesh);

      // Modular precast units (each piece typically 1.5m to 2.5m)
      const modularUnitLen = spanM > 4.0 ? Math.min(2.5, spanM / Math.max(1, Math.round(spanM / 2.0))) : spanM;
      const numUnits = Math.max(1, Math.round(spanM / modularUnitLen));
      const actualUnitLen = spanM / numUnits;

      for (let u = 0; u < numUnits; u++) {
        const uMidX = -spanM * 0.5 + (u + 0.5) * actualUnitLen;
        const uLen = actualUnitLen - 0.02; // 20mm precast joint gap

        // Base slab of U-channel unit
        const baseGeo = new THREE.BoxGeometry(uLen, vBaseTM, vOuterW);
        const baseMesh = new THREE.Mesh(baseGeo, concreteDrainMat);
        baseMesh.position.set(uMidX, -vTotalDepthM + vBaseTM * 0.5, 0);
        baseMesh.castShadow = true;
        baseMesh.receiveShadow = true;
        segGroup.add(baseMesh);

        // Left vertical wall
        const leftZ = -(vWidthM * 0.5 + vWallTM * 0.5);
        const leftWallGeo = new THREE.BoxGeometry(uLen, vDepthM, vWallTM);
        const leftWallMesh = new THREE.Mesh(leftWallGeo, concreteDrainMat);
        leftWallMesh.position.set(uMidX, -vDepthM * 0.5, leftZ);
        leftWallMesh.castShadow = true;
        leftWallMesh.receiveShadow = true;
        segGroup.add(leftWallMesh);

        // Right vertical wall
        const rightZ = vWidthM * 0.5 + vWallTM * 0.5;
        const rightWallGeo = new THREE.BoxGeometry(uLen, vDepthM, vWallTM);
        const rightWallMesh = new THREE.Mesh(rightWallGeo, concreteDrainMat);
        rightWallMesh.position.set(uMidX, -vDepthM * 0.5, rightZ);
        rightWallMesh.castShadow = true;
        rightWallMesh.receiveShadow = true;
        segGroup.add(rightWallMesh);

        // Inner channel floor tint (darker base inside channel)
        const innerFloorGeo = new THREE.BoxGeometry(uLen, 0.02, vWidthM);
        const innerFloorMesh = new THREE.Mesh(innerFloorGeo, innerChannelMat);
        innerFloorMesh.position.set(uMidX, -vTotalDepthM + vBaseTM + 0.01, 0);
        segGroup.add(innerFloorMesh);

        // Modular Precast Cover Slabs
        if (drainParams.hasCover) {
          const coverGeo = new THREE.BoxGeometry(uLen, vCoverTM, vOuterW);
          const coverMesh = new THREE.Mesh(coverGeo, coverSlabMat);
          coverMesh.position.set(uMidX, vCoverTM * 0.5 + 0.02, 0);
          coverMesh.castShadow = true;
          coverMesh.receiveShadow = true;
          segGroup.add(coverMesh);

          // Central lifting / rainwater intake slot
          const slotLen = Math.min(0.35, uLen * 0.3);
          const slotGeo = new THREE.BoxGeometry(slotLen, vCoverTM + 0.01, 0.06 * visualScale);
          const slotMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
          const slotMesh = new THREE.Mesh(slotGeo, slotMat);
          slotMesh.position.set(uMidX, vCoverTM * 0.5 + 0.02, 0);
          segGroup.add(slotMesh);
        }

        // Edge outlines for each precast unit (visible definition at distance)
        const hw = vOuterW * 0.5, hh = vDepthM, hb = vBaseTM;
        const topY = (drainParams.hasCover ? vCoverTM : 0) + 0.02;
        const botY = -vTotalDepthM;
        const edgePts = [
          // Top rectangle of the unit
          new THREE.Vector3(uMidX - uLen * 0.5, topY, -hw),
          new THREE.Vector3(uMidX + uLen * 0.5, topY, -hw),
          new THREE.Vector3(uMidX + uLen * 0.5, topY, hw),
          new THREE.Vector3(uMidX - uLen * 0.5, topY, hw),
          new THREE.Vector3(uMidX - uLen * 0.5, topY, -hw),
        ];
        const edgeGeo = new THREE.BufferGeometry().setFromPoints(edgePts);
        const edgeLine = new THREE.Line(edgeGeo, edgeLineMat);
        segGroup.add(edgeLine);
      }

      // Water flow stream inside channel
      const waterDepth = vDepthM * 0.35;
      const waterGeo = new THREE.BoxGeometry(spanM, waterDepth, vWidthM - 0.04);
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.set(0, -vDepthM + waterDepth * 0.5 - vBaseTM + vBaseTM, 0);
      segGroup.add(waterMesh);

      // Crushed gravel trench backfill shoulders on both sides
      const shoulderW = 0.5 * visualScale;
      const shoulderH = 0.10 * Math.max(1, visualScale * 0.5);
      const shoulderGeo = new THREE.BoxGeometry(spanM, shoulderH, shoulderW);
      const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.9 });
      const leftShoulder = new THREE.Mesh(shoulderGeo, shoulderMat);
      leftShoulder.position.set(0, -shoulderH * 0.5, -(vOuterW * 0.5 + trenchExtraW + shoulderW * 0.5));
      leftShoulder.receiveShadow = true;
      segGroup.add(leftShoulder);

      const rightShoulder = new THREE.Mesh(shoulderGeo, shoulderMat);
      rightShoulder.position.set(0, -shoulderH * 0.5, vOuterW * 0.5 + trenchExtraW + shoulderW * 0.5);
      rightShoulder.receiveShadow = true;
      segGroup.add(rightShoulder);

      scene.add(segGroup);
    });

    return;
  }

  // 2. MATERIALS FOR PRECAST ELEMENTS (WALL)
  const concretePostMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0, // Clean smooth architectural concrete
    roughness: 0.55,
    metalness: 0.05,
  });
  const concretePanelMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea, // Smooth precast panel slab
    roughness: 0.6,
    metalness: 0.05,
  });
  const copingCapMat = new THREE.MeshStandardMaterial({
    color: 0xc8d3df, // Distinct precast coping beam cap
    roughness: 0.5,
    metalness: 0.05,
  });
  const footingMat = new THREE.MeshStandardMaterial({
    color: 0x64748b, // Foundation socket concrete
    roughness: 0.85,
    metalness: 0.05,
  });
  const retainingPanelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8, // Heavy-duty concrete for retaining planks
    roughness: 0.7,
    metalness: 0.05,
  });

  // 3. BUILD PRECAST POSTS (AT EVERY NODE IN THE ACTUAL 3D SHAPE)
  const postW = 0.3; // 300mm post width
  const postD = 0.35; // 350mm post depth
  const postH = wallH + 0.15; // slightly taller than panels

  nodes.forEach(node => {
    // Post column
    const colGeo = new THREE.BoxGeometry(postW, postH, postD);
    const colMesh = new THREE.Mesh(colGeo, concretePostMat);
    colMesh.position.set(node.x, node.y + postH * 0.5, node.z);
    colMesh.rotation.y = -(node.headingDeg * Math.PI) / 180;
    colMesh.castShadow = true;
    colMesh.receiveShadow = true;
    scene.add(colMesh);

    // Chamfered Post Top Cap
    const capGeo = new THREE.ConeGeometry(postW * 0.75, 0.12, 4);
    capGeo.rotateY(Math.PI / 4);
    const capMesh = new THREE.Mesh(capGeo, concretePostMat);
    capMesh.position.set(node.x, node.y + postH + 0.06, node.z);
    capMesh.castShadow = true;
    scene.add(capMesh);

    // Foundation Socket Pocket below ground
    const ftGeo = new THREE.BoxGeometry(1.2, 0.4, 1.2);
    const ftMesh = new THREE.Mesh(ftGeo, footingMat);
    ftMesh.position.set(node.x, node.y - 0.22, node.z);
    ftMesh.receiveShadow = true;
    scene.add(ftMesh);
  });

  // 4. BUILD PRECAST WALL PANELS & COPING BEAMS ALONG EVERY 3D SEGMENT
  segments.forEach(seg => {
    const spanM = seg.lengthM;
    const tierCount = seg.tierCount;
    const tierH = (wallH - 0.15) / tierCount;

    // Stacked Wall Panels (Slabs)
    for (let t = 0; t < tierCount; t++) {
      const slabY = seg.midY + t * tierH + tierH * 0.5;
      const isRetainingTier = seg.hasRetaining && t === 0;

      const slabGeo = new THREE.BoxGeometry(spanM - 0.06, tierH - 0.015, isRetainingTier ? 0.15 : 0.12);
      const slabMesh = new THREE.Mesh(slabGeo, isRetainingTier ? retainingPanelMat : concretePanelMat);
      slabMesh.position.set(seg.midX, slabY, seg.midZ);
      slabMesh.rotation.y = -seg.angleXZ;
      slabMesh.castShadow = true;
      slabMesh.receiveShadow = true;
      scene.add(slabMesh);
    }

    // Coping Beam Cap
    if (seg.hasCoping) {
      const copingGeo = new THREE.BoxGeometry(spanM, 0.15, 0.3);
      const copingMesh = new THREE.Mesh(copingGeo, copingCapMat);
      copingMesh.position.set(seg.midX, seg.midY + wallH - 0.075, seg.midZ);
      copingMesh.rotation.y = -seg.angleXZ;
      copingMesh.castShadow = true;
      copingMesh.receiveShadow = true;
      scene.add(copingMesh);
    }

    // Inspection Walkway along the perimeter of this segment
    const pathGeo = new THREE.BoxGeometry(spanM, 0.06, 1.5);
    const pathMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7 });
    const pathMesh = new THREE.Mesh(pathGeo, pathMat);
    const normX = -Math.sin(seg.angleXZ) * 1.2;
    const normZ = Math.cos(seg.angleXZ) * 1.2;
    pathMesh.position.set(seg.midX + normX, seg.midY + 0.03, seg.midZ + normZ);
    pathMesh.rotation.y = -seg.angleXZ;
    pathMesh.receiveShadow = true;
    scene.add(pathMesh);
  });

  // 5. LOW LANDSCAPE BUSHES ONLY (NO TALL TREES HIDING THE WALL)
  // Height 0.35m–0.5m so the precast wall panels and joints remain 100% visible
  segments.forEach((seg, sIdx) => {
    const normX = -Math.sin(seg.angleXZ);
    const normZ = Math.cos(seg.angleXZ);

    // Low neat landscape shrub outside walkway (offset 2.2m from wall)
    createLowShrub(scene, seg.midX + normX * 2.2, seg.midZ + normZ * 2.2, seg.midY, 0.35 + (sIdx % 3) * 0.08);

    // Low shrub inside lawn courtyard (offset 1.8m inside wall)
    if (sIdx % 2 === 0) {
      createLowShrub(scene, seg.midX - normX * 2.0, seg.midZ - normZ * 2.0, seg.midY, 0.3 + (sIdx % 2) * 0.1);
    }

    // Corner decorative flowering shrub at each post
    createLowShrub(scene, seg.startNode.x + normX * 0.8, seg.startNode.z + normZ * 0.8, seg.startNode.y, 0.32);
  });
}

// Helper: Create Small Manicured Landscape Shrub (Never Obstructs the Wall)
function createLowShrub(scene: THREE.Scene, x: number, z: number, groundY: number, radius: number) {
  const shrubGeo = new THREE.DodecahedronGeometry(radius, 1);
  const shrubMat = new THREE.MeshStandardMaterial({
    color: radius > 0.35 ? 0x16a34a : 0x15803d, // Varied natural garden green
    roughness: 0.8,
  });
  const shrubMesh = new THREE.Mesh(shrubGeo, shrubMat);
  shrubMesh.position.set(x, groundY + radius * 0.65, z);
  shrubMesh.castShadow = true;
  shrubMesh.receiveShadow = true;
  scene.add(shrubMesh);
}

// ============================================================================
// STANDALONE HTML GENERATOR (Self-Contained Offline 3D Client Presentation)
// ============================================================================
function generateStandaloneHtml(data: {
  projectName: string;
  clientName: string;
  wallHeightMm: number;
  layout: ComputedLayout;
  concreteGrade: string;
  finishType: string;
  slabCountTiers: number;
  isDrain?: boolean;
  drainWidthMm?: number;
  drainDepthMm?: number;
}) {
  const L = data.layout.totalLengthM;
  const H = Number((data.wallHeightMm / 1000).toFixed(2));
  const { center, diagonal, width, depth } = data.layout.bounds;

  const nodesJson = JSON.stringify(data.layout.nodes);
  const segmentsJson = JSON.stringify(data.layout.segments);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${data.projectName} — 3D ${data.isDrain ? "Precast Drain" : "Precast Compound Wall"} Showcase</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #020617; color: #fff; overflow: hidden; height: 100vh; }
    #canvas-container { width: 100vw; height: 100vh; }
    .glass-card { background: rgba(15, 23, 42, 0.85); backdrop-filter: blur(12px); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 12px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); }
    .header-bar { position: absolute; top: 16px; left: 16px; right: 16px; display: flex; justify-content: space-between; align-items: center; pointer-events: none; }
    .header-info { padding: 10px 16px; pointer-events: auto; }
    .header-info h1 { font-size: 15px; font-weight: 700; color: #fff; display: flex; align-items: center; gap: 8px; }
    .badge { background: rgba(16, 185, 129, 0.2); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3); font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px; }
    .header-info p { font-size: 11px; color: #94a3b8; margin-top: 2px; }
    .bottom-bar { position: absolute; bottom: 16px; left: 16px; right: 16px; display: flex; justify-content: space-between; align-items: center; pointer-events: none; flex-wrap: wrap; gap: 8px; }
    .specs-badge { padding: 8px 14px; font-family: monospace; font-size: 11px; pointer-events: auto; }
    .controls-bar { display: flex; gap: 4px; padding: 4px; pointer-events: auto; }
    .btn { background: transparent; border: none; color: #cbd5e1; padding: 6px 12px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer; transition: all 0.2s; }
    .btn:hover { background: rgba(255,255,255,0.1); color: #fff; }
    .btn.active { background: #059669; color: #fff; }
  </style>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>
</head>
<body>
  <div id="canvas-container"></div>

  <div class="header-bar">
    <div class="glass-card header-info">
      <h1>${data.projectName} <span class="badge">${data.isDrain ? "PRECAST DRAIN 3D SHOWCASE" : "REAL TOPOGRAPHY 3D SHOWCASE"}</span></h1>
      <p>Client: <strong style="color: #fff;">${data.clientName}</strong> · Precast Concrete ${data.isDrain ? "Stormwater Drainage Infrastructure" : "Perimeter Boundary"}</p>
    </div>
  </div>

  <div class="bottom-bar">
    <div class="glass-card specs-badge">
      <span style="color: #34d399; font-weight: bold;">${L} m Run</span> ·
      <span>${data.isDrain ? `${((data.drainDepthMm || 1200) / 1000).toFixed(2)} m Depth (${data.drainWidthMm || 1000}mm W)` : `${H} m Height (${data.slabCountTiers} Tiers)`}</span> ·
      <span>${data.layout.segments.length} ${data.isDrain ? "Precast Units" : "Bays"}</span> ·
      <span style="color: #38bdf8;">${data.concreteGrade}</span>
    </div>

    <div class="glass-card controls-bar">
      <button class="btn active" id="btn-aerial" onclick="setPreset('aerial')">🧭 Aerial Drone</button>
      <button class="btn" id="btn-eye" onclick="setPreset('eye')">👁️ Eye-Level</button>
      <button class="btn" id="btn-elevation" onclick="setPreset('elevation')">🏛️ Elevation</button>
      <button class="btn" id="btn-iso" onclick="setPreset('iso')">📐 Isometric</button>
      <button class="btn" id="btn-hero" onclick="setPreset('hero')">🔍 Detail View</button>
      <button class="btn" id="btn-tour" onclick="toggleTour()">🔄 Play Tour</button>
    </div>
  </div>

  <script>
    const nodes = ${nodesJson};
    const segments = ${segmentsJson};
    const wallH = ${H};
    const center = new THREE.Vector3(${center.x}, ${center.y}, ${center.z});
    const diagonal = ${diagonal};
    const width = ${width};
    const depth = ${depth};

    let isAutoOrbit = false;
    let orbitAngle = 0;
    let targetCamPos = null;
    let targetControlsTarget = null;

    const container = document.getElementById("canvas-container");
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbeafe);
    scene.fog = new THREE.FogExp2(0xdbeafe, 0.003);

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x166534, 0.95);
    hemiLight.position.set(0, 60, 0);
    scene.add(hemiLight);

    const sun = new THREE.DirectionalLight(0xfffaed, 1.85);
    sun.position.set(60, 80, 50);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    scene.add(sun);

    // Topography Terrain
    const margin = Math.max(30, diagonal * 0.35);
    const terrainGeo = new THREE.PlaneGeometry(width + margin * 2, depth + margin * 2, 64, 64);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const wx = center.x + vx;
      const wz = center.z + vz;

      let wY = 0, tw = 0;
      for (let k = 0; k < nodes.length; k++) {
        const d = Math.hypot(wx - nodes[k].x, wz - nodes[k].z);
        const w = 1 / Math.pow(Math.max(1.5, d), 1.8);
        wY += nodes[k].y * w;
        tw += w;
      }
      const yL = tw > 0 ? wY / tw : 0;
      pos.setY(i, yL + Math.sin(wx * 0.035) * 0.45 + Math.cos(wz * 0.04) * 0.35);
    }
    terrainGeo.computeVertexNormals();

    const terrain = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.85 }));
    terrain.position.set(center.x, -0.05, center.z);
    terrain.receiveShadow = true;
    scene.add(terrain);

    // Precast Elements
    const postMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 });
    const panelMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.6 });
    const copingMat = new THREE.MeshStandardMaterial({ color: 0xc8d3df, roughness: 0.5 });

    nodes.forEach(n => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.3, wallH + 0.15, 0.35), postMat);
      col.position.set(n.x, n.y + (wallH + 0.15) * 0.5, n.z);
      col.rotation.y = -(n.headingDeg * Math.PI) / 180;
      col.castShadow = true;
      scene.add(col);
    });

    segments.forEach(seg => {
      const tierCount = seg.tierCount || 4;
      const tierH = (wallH - 0.15) / tierCount;

      for (let t = 0; t < tierCount; t++) {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(seg.lengthM - 0.06, tierH - 0.015, 0.12), panelMat);
        slab.position.set(seg.midX, seg.midY + t * tierH + tierH * 0.5, seg.midZ);
        slab.rotation.y = -seg.angleXZ;
        slab.castShadow = true;
        scene.add(slab);
      }

      if (seg.hasCoping) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(seg.lengthM, 0.15, 0.3), copingMat);
        cap.position.set(seg.midX, seg.midY + wallH - 0.075, seg.midZ);
        cap.rotation.y = -seg.angleXZ;
        cap.castShadow = true;
        scene.add(cap);
      }
    });

    // Low Bushes Only (No tall trees hiding the wall)
    function addLowShrub(x, z, groundY, r) {
      const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.8 }));
      shrub.position.set(x, groundY + r * 0.65, z);
      shrub.castShadow = true;
      scene.add(shrub);
    }

    segments.forEach((seg, idx) => {
      const normX = -Math.sin(seg.angleXZ);
      const normZ = Math.cos(seg.angleXZ);
      addLowShrub(seg.midX + normX * 2.2, seg.midZ + normZ * 2.2, seg.midY, 0.35);
      if (idx % 2 === 0) addLowShrub(seg.midX - normX * 2.0, seg.midZ - normZ * 2.0, seg.midY, 0.3);
    });

    function setPreset(p) {
      document.querySelectorAll(".btn").forEach(b => b.classList.remove("active"));
      const btn = document.getElementById("btn-" + p);
      if (btn) btn.classList.add("active");

      const D = Math.max(18, diagonal);
      if (p === "aerial") {
        targetCamPos = new THREE.Vector3(center.x, center.y + Math.max(28, D * 1.35), center.z + D * 0.45);
        targetControlsTarget = center.clone();
      } else if (p === "eye") {
        const n0 = nodes[0] || { x: 0, y: 0, z: 0 };
        const n1 = nodes[1] || { x: 10, y: 0, z: 0 };
        const dir = new THREE.Vector3(n1.x - n0.x, 0, n1.z - n0.z).normalize();
        targetCamPos = new THREE.Vector3(n0.x - dir.z * 2.0, n0.y + 1.7, n0.z + dir.x * 2.0);
        targetControlsTarget = new THREE.Vector3(n0.x + dir.x * 35, n0.y + 1.7, n0.z + dir.z * 35);
      } else if (p === "elevation") {
        const seg = segments[0];
        const normX = -Math.sin(seg ? seg.angleXZ : 0);
        const normZ = Math.cos(seg ? seg.angleXZ : 0);
        targetCamPos = new THREE.Vector3(center.x + normX * Math.max(16, D * 0.9), center.y + wallH * 0.5, center.z + normZ * Math.max(16, D * 0.9));
        targetControlsTarget = new THREE.Vector3(center.x, center.y + wallH * 0.5, center.z);
      } else if (p === "iso") {
        targetCamPos = new THREE.Vector3(center.x + D * 0.72, center.y + D * 0.6, center.z + D * 0.72);
        targetControlsTarget = center.clone();
      } else if (p === "hero") {
        const cn = nodes.find(n => n.isCorner) || nodes[1] || nodes[0];
        targetCamPos = new THREE.Vector3(cn.x + 3.8, cn.y + wallH * 0.85, cn.z + 4.2);
        targetControlsTarget = new THREE.Vector3(cn.x, cn.y + wallH * 0.65, cn.z);
      }
    }

    function toggleTour() {
      isAutoOrbit = !isAutoOrbit;
      document.getElementById("btn-tour").classList.toggle("active", isAutoOrbit);
      if (isAutoOrbit) {
        targetCamPos = null;
        targetControlsTarget = null;
      }
    }

    setPreset("aerial");

    function render() {
      requestAnimationFrame(render);

      if (targetCamPos) {
        camera.position.lerp(targetCamPos, 0.075);
        if (camera.position.distanceTo(targetCamPos) < 0.08) {
          camera.position.copy(targetCamPos);
          targetCamPos = null;
        }
      }

      if (targetControlsTarget) {
        controls.target.lerp(targetControlsTarget, 0.075);
        if (controls.target.distanceTo(targetControlsTarget) < 0.08) {
          controls.target.copy(targetControlsTarget);
          targetControlsTarget = null;
        }
      }

      if (isAutoOrbit && !targetCamPos) {
        orbitAngle += 0.004;
        const orbitR = Math.max(25, diagonal * 0.85);
        camera.position.x = center.x + Math.cos(orbitAngle) * orbitR;
        camera.position.z = center.z + Math.sin(orbitAngle) * orbitR;
        camera.position.y = center.y + Math.max(16, diagonal * 0.55) + Math.sin(orbitAngle * 0.5) * 3;
        controls.target.copy(center);
      }
      controls.update();
      renderer.render(scene, camera);
    }
    render();

    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
  </script>
</body>
</html>`;
}
