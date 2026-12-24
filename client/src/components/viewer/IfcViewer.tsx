import React, { useEffect, useRef, useState } from 'react';
import type { Viewer } from '@xeokit/xeokit-sdk';
import { StatusBadge } from "@/components/StatusBadge";
import { Search, X, UploadCloud, Loader2, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, RefreshCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { convertIfcToXkt } from "@/lib/ifc-to-xkt";

const CLOUD_MODEL_BUCKET = "ifc-models";

const getLocalConverterOrigin = () => {
    if (typeof window === "undefined") return "http://localhost:3001";
    const { protocol, hostname } = window.location;

    // On a PC, localhost is correct. On a mobile phone opening the dev app via the
    // PC/LAN IP, localhost means the phone itself, so use the same host on port 3001.
    if (hostname === "localhost" || hostname === "127.0.0.1") return "http://localhost:3001";

    // Avoid mixed-content calls from hosted HTTPS previews; those should use the
    // cloud-mirrored model directly.
    if (protocol !== "http:") return null;

    return `${protocol}//${hostname}:3001`;
};

const toAppModelUrl = (url: string) => {
    if (/^https?:\/\//i.test(url)) return url;
    if (typeof window === "undefined") return url;
    return `${window.location.origin}${url.startsWith("/") ? url : `/${url}`}`;
};

interface ElementData {
  id: string;
  mark: string;
  type: string;
  floor: string;
  status: string;
  project_code: string;
  created_at?: string;
  ifc_guid?: string;
}

export function normalizeFloorName(raw?: string | null): string {
    const s = (raw || "").trim().toUpperCase();
    if (!s || s === "ALL" || s === "ALL FLOORS") return "All";

    // Check if precast mark format like PW-1F-01, CW-GF-41, HCS-2F-12
    const markMatch = s.match(/-(\d+F|GF)-/i);
    if (markMatch) {
        return markMatch[1].toUpperCase();
    }

    // Standard building levels
    if (s.includes("GF") || s.includes("GROUND") || s.includes("PLINTH") || s.includes("LEVEL 0") || s.includes("STILT")) {
        return "GF";
    }
    if (s.includes("1F") || s.includes("1ST") || s.includes("LEVEL 1") || s.includes("FLOOR 1") || s.includes("FIRST")) {
        return "1F";
    }
    if (s.includes("2F") || s.includes("2ND") || s.includes("LEVEL 2") || s.includes("FLOOR 2") || s.includes("SECOND")) {
        return "2F";
    }
    if (s.includes("3F") || s.includes("3RD") || s.includes("LEVEL 3") || s.includes("FLOOR 3") || s.includes("THIRD")) {
        return "3F";
    }
    if (s.includes("4F") || s.includes("4TH") || s.includes("LEVEL 4") || s.includes("FLOOR 4") || s.includes("FOURTH")) {
        return "4F";
    }
    if (s.includes("5F") || s.includes("5TH") || s.includes("LEVEL 5") || s.includes("FLOOR 5") || s.includes("FIFTH")) {
        return "5F";
    }
    if (s.includes("ROOF") || s.includes("TERRACE") || s.includes("TF")) {
        return "Terrace / Roof";
    }

    // Strip technical CAD suffixes: SSL, FFL, LVL, LEVEL, SLAB
    const cleaned = s.replace(/\s*(SSL|FFL|LVL|LEVEL|SLAB|FINISH)\b/gi, "").trim();
    return cleaned || s;
}

export interface IfcViewerProps {
  projectId: string;
  elements: ElementData[];
  viewMode?: "2d" | "3d";
  onStatusChange?: (elementId: string, newStatus: string) => Promise<void>;
  selectedFloor?: string;
  onFloorChange?: (floor: string) => void;
}

const COLOR_MAP: Record<string, number[]> = {
  "Erected": [0.0, 0.65, 0.2],
  "Dispatched": [0.85, 0.35, 0.0],
  "Casted": [0.85, 0.65, 0.0],
  "In Production": [0.0, 0.48, 1.0],
  "Planned": [0.1, 0.45, 0.85],
  "Not Started": [0.39, 0.45, 0.55],
};

type XeokitViewer = Viewer & {
    metaScene: any;
    scene: any;
    cameraFlight: any;
};

const getSubtreeObjectIds = (viewer: XeokitViewer, id: string): string[] => {
    if (typeof viewer.metaScene?.getObjectIDsInSubtree === 'function') {
        const childIds = viewer.metaScene.getObjectIDsInSubtree(id);
        if (childIds?.length) return childIds;
    }
    return [id];
};

const expandToSceneObjectIds = (viewer: XeokitViewer, ids: string[]) => {
    const expanded = ids.flatMap(id => getSubtreeObjectIds(viewer, id));
    return Array.from(new Set(expanded)).filter(id => viewer.scene.objects[id]);
};

const isValidAABB = (aabb?: ArrayLike<number>) => {
    if (!aabb || aabb.length !== 6 || !Array.from(aabb).every(Number.isFinite)) return false;
    return (aabb[3] - aabb[0]) > 0.001 && (aabb[4] - aabb[1]) > 0.001 && (aabb[5] - aabb[2]) > 0.001;
};

const focusCameraOnObjects = (viewer: XeokitViewer, ids: string[], duration = 0.8) => {
    const validIds = expandToSceneObjectIds(viewer, ids);
    const aabb = validIds.length ? viewer.scene.getAABB(validIds) : viewer.scene.aabb;
    if (isValidAABB(aabb)) {
        viewer.cameraFlight.flyTo({ aabb, duration, fitFOV: 70 });
        return true;
    }
    return false;
};

const retryFocusCameraOnObjects = (viewer: XeokitViewer, ids: string[], fallbackAABB?: ArrayLike<number>, attempts = 12) => {
    let attempt = 0;
    const run = () => {
        if (focusCameraOnObjects(viewer, ids, attempt === 0 ? 0.4 : 0.25)) return;
        attempt += 1;
        if (attempt < attempts) {
            window.setTimeout(run, 250);
            return;
        }
        if (fallbackAABB && isValidAABB(fallbackAABB)) {
            viewer.cameraFlight.flyTo({ aabb: fallbackAABB, duration: 0.5, fitFOV: 70 });
        }
    };
    run();
};

export function IfcViewer({ 
    projectId, 
    elements, 
    viewMode = "3d", 
    onStatusChange,
    selectedFloor: propSelectedFloor,
    onFloorChange: propOnFloorChange,
}: IfcViewerProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const [viewer, setViewer] = useState<Viewer | null>(null);
    const [selectedObject, setSelectedObject] = useState<any>(null);
    const [selectedElementData, setSelectedElementData] = useState<ElementData | null>(null);
    const [searchQuery, setSearchQuery] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [uploading, setUploading] = useState(false);
    const [uploadPhase, setUploadPhase] = useState<"uploading" | "converting" | null>(null);
    const [progressPct, setProgressPct] = useState(0);
    const [estimatedTimeLeft, setEstimatedTimeLeft] = useState<number | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [isolatedStatus, setIsolatedStatus] = useState<string>("All");
    const [internalFloor, setInternalFloor] = useState<string>("All");
    const selectedFloor = propSelectedFloor !== undefined ? propSelectedFloor : internalFloor;
    const setSelectedFloor = (floor: string) => {
        setInternalFloor(floor);
        if (propOnFloorChange) propOnFloorChange(floor);
    };
    const currentModelSourceRef = useRef<"local" | "cloud" | null>(null);
    const [modelReady, setModelReady] = useState(false);

    const uniqueFloors = React.useMemo(() => {
        const floorsSet = new Set<string>();
        elements.forEach(e => {
            if (e.floor) {
                const norm = normalizeFloorName(e.floor);
                if (norm && norm !== "All") floorsSet.add(norm);
            }
            const m = (e.mark || "").toUpperCase();
            const match = m.match(/-(\d+F|GF)-/);
            if (match) {
                floorsSet.add(match[1]);
            }
        });
        const xViewer = viewer as XeokitViewer | null;
        if (xViewer?.metaScene?.metaObjects) {
            Object.values(xViewer.metaScene.metaObjects).forEach((mo: any) => {
                if (mo.type === "IfcBuildingStorey" && mo.name) {
                    const norm = normalizeFloorName(mo.name);
                    if (norm && norm !== "All") floorsSet.add(norm);
                }
            });
        }

        const FLOOR_ORDER = ["GF", "1F", "2F", "3F", "4F", "5F", "6F", "7F", "Terrace / Roof"];
        const sorted = Array.from(floorsSet).sort((a, b) => {
            const iA = FLOOR_ORDER.indexOf(a);
            const iB = FLOOR_ORDER.indexOf(b);
            if (iA !== -1 && iB !== -1) return iA - iB;
            if (iA !== -1) return -1;
            if (iB !== -1) return 1;
            return a.localeCompare(b);
        });

        return ["All", ...sorted];
    }, [elements, viewer, modelReady]);

    const [elementMappings, setElementMappings] = useState<Record<string, string>>({});

    const markToGlobalIdRef = useRef<Record<string, string>>({});
    const globalIdToElementRef = useRef<Record<string, ElementData>>({});
    const mappedObjectIdsRef = useRef<string[]>([]);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const activeViewerRef = useRef<Viewer | null>(null);
    // Always-current refs so async callbacks (model.on("loaded")) see the latest data
    const elementsRef = useRef<ElementData[]>(elements);
    const elementMappingsRef = useRef<Record<string, string>>(elementMappings);
    const modelReadyRef = useRef<boolean>(false);

    // Keep refs in sync with latest props/state
    useEffect(() => { elementsRef.current = elements; }, [elements]);
    useEffect(() => { elementMappingsRef.current = elementMappings; }, [elementMappings]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        
        if (!canvasRef.current || !projectId || projectId === "all") {
            setError("Please select a specific project to view the 3D model.");
            return;
        }

        setError(null);
        setViewer(null);
        setSelectedElementData(null);
        setSelectedObject(null);
        setSelectedFloor("All");
        setIsolatedStatus("All");
        setSearchQuery("");
        setModelReady(false);
        markToGlobalIdRef.current = {};
        globalIdToElementRef.current = {};
        mappedObjectIdsRef.current = [];
        modelReadyRef.current = false;
        
        let isMounted = true;
        let currentViewer: Viewer | null = null;
        let loadGeneration = 0;
        let statusInterval: ReturnType<typeof setTimeout> | null = null;
        const localConverterOrigin = getLocalConverterOrigin();
        const canvas = canvasRef.current;
        const loadLocalModel = (xktUrl: string) => {
            currentModelSourceRef.current = "local";
            const versionedUrl = `${toAppModelUrl(xktUrl)}?v=${Date.now()}`;
            loadViewerEngine(versionedUrl);
            fetch(versionedUrl, { cache: "no-store" })
                .then(r => {
                    if (!r.ok) throw new Error("Local converted model was not readable");
                    return r.blob();
                })
                .then(blob => {
                    if (!blob.size) throw new Error("Local converted model was empty");
                    return supabase.storage
                        .from(CLOUD_MODEL_BUCKET)
                        .upload(`${projectId}/model.xkt`, blob, { upsert: true, contentType: 'application/octet-stream' });
                })
                .then(({ error }) => {
                    if (error) console.warn('Cloud mirror failed:', error.message);
                })
                .catch((mirrorErr) => console.warn('Cloud mirror error:', mirrorErr));
        };

        const checkStatusAndLoad = async () => {
            try {
                // 1. Try the local conversion server first (dev PC / LAN mobile).
                //    Its XKT output is known to render correctly.
                if (localConverterOrigin) {
                    try {
                        const res = await fetch(`${localConverterOrigin}/api/convert/status/${projectId}`, { cache: "no-store" });
                        if (!res.ok) throw new Error("Local conversion server status check failed");
                        const data = await res.json();
                        if (!isMounted) return;

                        if (data.status === 'converting') {
                            setUploading(true);
                            setUploadPhase("converting");
                            setProgressPct(data.progressPct);
                            setEstimatedTimeLeft(data.estimatedTimeLeft);
                            statusInterval = setTimeout(checkStatusAndLoad, 2000);
                            return;
                        } else if (data.status === 'done') {
                            setUploading(false);
                            setUploadPhase(null);
                            loadLocalModel(data.xktUrl || `/storage/projects/${projectId}/model.xkt`);
                            return;
                        }
                    } catch {
                        // local/LAN server not reachable (mobile outside LAN / prod) — ignore.
                    }
                }

                // 2. Fallback: cloud storage (mobile / other devices).
                const { data: signed, error: signErr } = await supabase
                    .storage
                    .from(CLOUD_MODEL_BUCKET)
                    .createSignedUrl(`${projectId}/model.xkt`, 3600);

                if (!isMounted) return;

                if (!signErr && signed?.signedUrl) {
                    setUploading(false);
                    setUploadPhase(null);
                    currentModelSourceRef.current = "cloud";
                    loadViewerEngine(signed.signedUrl);
                    return;
                }

                if (isMounted) {
                    setError("No 3D model uploaded for this project yet. Upload an IFC file to get started.");
                    setUploading(false);
                }
            } catch (err) {
                console.error("Could not check status", err);
                if (isMounted) setError("Could not check 3D model status.");
            }
        };

        const sizeCanvasToContainer = () => {
            const canvasEl = canvasRef.current;
            const containerEl = containerRef.current;
            if (!canvasEl || !containerEl) return false;

            const rect = containerEl.getBoundingClientRect();
            const width = Math.max(1, Math.floor(rect.width));
            const height = Math.max(1, Math.floor(rect.height));
            canvasEl.style.width = `${width}px`;
            canvasEl.style.height = `${height}px`;
            return width > 1 && height > 1;
        };

        const loadViewerEngine = (xktUrl: string) => {
            const thisLoad = ++loadGeneration;
            import('@xeokit/xeokit-sdk').then(({ Viewer, XKTLoaderPlugin }) => {
                if (!isMounted || !canvas || thisLoad !== loadGeneration) return;

                if (currentViewer) {
                    try {
                        currentViewer.destroy();
                    } catch (destroyErr) {
                        console.warn("Previous 3D viewer cleanup failed", destroyErr);
                    }
                    currentViewer = null;
                }

                if (!sizeCanvasToContainer()) {
                    setError("3D viewer area is not ready yet. Please reopen the viewer.");
                    return;
                }
                
                const newViewer = new Viewer({
                    canvasElement: canvas,
                    transparent: true
                });
                currentViewer = newViewer;
                activeViewerRef.current = newViewer;
                newViewer.scene.highlightMaterial.fillAlpha = 0.45;
                newViewer.scene.selectedMaterial.fillAlpha = 0.65;
                newViewer.scene.xrayMaterial.fillAlpha = 0.08;
                newViewer.scene.xrayMaterial.edgeAlpha = 0.25;

                const resizeObserver = new ResizeObserver(() => {
                    if (!isMounted) return;
                    sizeCanvasToContainer();
                });
                if (containerRef.current) resizeObserver.observe(containerRef.current);

                newViewer.camera.eye = [-3.93, 2.85, 27.01];
                newViewer.camera.look = [4.40, 3.72, 8.89];
                newViewer.camera.up = [-0.01, 0.99, 0.039];

                const xktLoader = new XKTLoaderPlugin(newViewer);
                setLoading(true);
                const model = xktLoader.load({
                    id: "myModel",
                    src: xktUrl,
                    edges: true
                });

                model.on("loaded", () => {
                    if (!isMounted || thisLoad !== loadGeneration) return;
                    setLoading(false);
                    setError(null);
                    sizeCanvasToContainer();
                    
                    // Wait until DB elements are mapped below, then fit camera to those
                    // elements instead of the full scene. Some XKT files include large
                    // reference/site extents, which made the precast elements look blank.
                    
                    // Build mark→globalId map from IFC metaObject names and scene objects.
                    // Captures:
                    // 1. Direct metaObject and scene object IDs
                    // 2. Full metaObject names (e.g. "PW-1F-01")
                    // 3. Every colon-separated segment (e.g. "Basic Wall:PW-1F-01:6101222" -> "PW-1F-01", "6101222")
                    // 4. Regex-matched precast mark patterns (e.g. "PW-1F-01", "CW-1F-02")
                    // 5. Property set properties ("Mark", "HostMark", etc.)
                    if (newViewer.metaScene.metaObjects) {
                        Object.values(newViewer.metaScene.metaObjects).forEach((metaObject: any) => {
                            const id = metaObject.id;
                            if (!id) return;

                            // Direct ID indexing
                            if (!markToGlobalIdRef.current[id]) markToGlobalIdRef.current[id] = id;
                            if (!markToGlobalIdRef.current[id.toLowerCase()]) markToGlobalIdRef.current[id.toLowerCase()] = id;

                            if (metaObject.name) {
                                const rawName = String(metaObject.name).trim();
                                if (!markToGlobalIdRef.current[rawName]) markToGlobalIdRef.current[rawName] = id;
                                if (!markToGlobalIdRef.current[rawName.toLowerCase()]) markToGlobalIdRef.current[rawName.toLowerCase()] = id;

                                // Split by colon (Revit assembly format: Category:Mark:ID or Type:Mark)
                                const colonParts = rawName.split(':').map((p: string) => p.trim()).filter(Boolean);
                                colonParts.forEach((part: string) => {
                                    if (part.length > 1) {
                                        if (!markToGlobalIdRef.current[part]) markToGlobalIdRef.current[part] = id;
                                        if (!markToGlobalIdRef.current[part.toLowerCase()]) markToGlobalIdRef.current[part.toLowerCase()] = id;
                                    }
                                });

                                // Regex pattern to find precast element marks like PW-1F-01, CW-GF-41, HCS-2F-12
                                const markRegex = /\b([A-Za-z0-9]{1,6}-[0-9A-Za-z]{1,6}-[0-9A-Za-z]{1,6})\b/g;
                                const matches = rawName.match(markRegex);
                                if (matches) {
                                    matches.forEach((m: string) => {
                                        const mTrim = m.trim();
                                        if (!markToGlobalIdRef.current[mTrim]) markToGlobalIdRef.current[mTrim] = id;
                                        if (!markToGlobalIdRef.current[mTrim.toLowerCase()]) markToGlobalIdRef.current[mTrim.toLowerCase()] = id;
                                    });
                                }
                            }

                            // Scan IFC property sets for Mark / HostMark values
                            if (!metaObject.propertySets) return;
                            metaObject.propertySets.forEach((propSet: any) => {
                                if (!propSet.properties) return;
                                propSet.properties.forEach((prop: any) => {
                                    if (!prop.name || !prop.value || typeof prop.value !== 'string') return;
                                    const propNameLower = prop.name.toLowerCase().trim();
                                    const isMarkProp = (
                                        propNameLower === "mark" ||
                                        propNameLower === "hostmark" ||
                                        propNameLower === "host mark" ||
                                        propNameLower === "element mark"
                                    );
                                    if (isMarkProp) {
                                        const val = prop.value.trim();
                                        if (val && val.length > 1) {
                                            if (!markToGlobalIdRef.current[val]) {
                                                markToGlobalIdRef.current[val] = metaObject.id;
                                            }
                                            if (!markToGlobalIdRef.current[val.toLowerCase()]) {
                                                markToGlobalIdRef.current[val.toLowerCase()] = metaObject.id;
                                            }
                                        }
                                    }
                                });
                            });
                        });
                    }

                    // Also index scene object IDs directly
                    if (newViewer.scene?.objects) {
                        Object.keys(newViewer.scene.objects).forEach(objId => {
                            if (!markToGlobalIdRef.current[objId]) markToGlobalIdRef.current[objId] = objId;
                            if (!markToGlobalIdRef.current[objId.toLowerCase()]) markToGlobalIdRef.current[objId.toLowerCase()] = objId;

                            const markRegex = /\b([A-Za-z0-9]{1,6}-[0-9A-Za-z]{1,6}-[0-9A-Za-z]{1,6})\b/g;
                            const matches = objId.match(markRegex);
                            if (matches) {
                                matches.forEach((m: string) => {
                                    const mTrim = m.trim();
                                    if (!markToGlobalIdRef.current[mTrim]) markToGlobalIdRef.current[mTrim] = objId;
                                    if (!markToGlobalIdRef.current[mTrim.toLowerCase()]) markToGlobalIdRef.current[mTrim.toLowerCase()] = objId;
                                });
                            }
                        });
                    }

                    const globalIdMap: Record<string, ElementData> = {};
                    const mappedIdsForInitialFocus: string[] = [];
                    
                    // Debug logging
                    const sceneObjectKeys = Object.keys(newViewer.scene.objects);
                    console.log(`[IfcViewer] Total scene objects: ${sceneObjectKeys.length}`);
                    console.log(`[IfcViewer] Sample scene object IDs:`, sceneObjectKeys.slice(0, 5));
                    if (sceneObjectKeys.length === 0) {
                        const source = currentModelSourceRef.current;
                        if (source === "cloud") {
                            setError("The saved cloud 3D model has no renderable geometry. Re-upload the IFC from your PC while the local converter is running, then open it again on mobile.");
                        } else {
                            setError("The converted 3D model has no renderable geometry. Please re-upload the IFC; the converter will rebuild the XKT without geometry stripping.");
                        }
                        setLoading(false);
                        setViewer(null);
                        try { newViewer.destroy(); } catch (destroyErr) { console.warn("Viewer cleanup after empty model failed", destroyErr); }
                        currentViewer = null;
                        return;
                    }
                    
                    const availableMarks = Object.keys(markToGlobalIdRef.current);
                    // Log only unique values (not the duplicated lowercase keys)
                    const uniqueMarks = availableMarks.filter(k => k === k.toLowerCase() || !availableMarks.includes(k.toLowerCase()));
                    console.log(`[IfcViewer] Mark/HostMark values extracted from IFC (${uniqueMarks.length} unique):`, uniqueMarks.slice(0, 30));
                    
                    // Diagnostic: show sample metaObject names + properties to understand IFC structure
                    if (uniqueMarks.length === 0) {
                        const metaObjSample = Object.values(newViewer.metaScene.metaObjects).slice(0, 10) as any[];
                        console.warn('[IfcViewer] No marks found! Sample metaObject names:', metaObjSample.map((m: any) => m.name));
                        const withProps = metaObjSample.find((m: any) => m.propertySets?.length > 0);
                        if (withProps) {
                            console.warn('[IfcViewer] Sample propertySets:', JSON.stringify(withProps.propertySets?.slice(0, 2)));
                        } else {
                            console.warn('[IfcViewer] No propertySets found on any sampled metaObjects (XKT may lack metadata)');
                        }
                    }

                    // Use elementsRef.current so we always get the latest elements
                    // even if React hasn't re-rendered since this callback was registered.
                    const currentElements = elementsRef.current;
                    const currentMappings = elementMappingsRef.current;
                    console.log(`[IfcViewer] DB elements to match (${currentElements.length} total):`, currentElements.slice(0, 10).map(e => ({ mark: e.mark, guid: e.ifc_guid, floor: e.floor })));

                    const applyElementColors = (elList: ElementData[], mappings: Record<string, string>) => {
                        const gMap: Record<string, ElementData> = {};
                        const focusIds: string[] = [];

                        elList.forEach(el => {
                            const targetGuid = el.ifc_guid ? el.ifc_guid.trim() : null;
                            const targetMark = el.mark ? el.mark.trim() : null;
                            const targetMarkLower = targetMark ? targetMark.toLowerCase() : null;
                            const targetGuidLower = targetGuid ? targetGuid.toLowerCase() : null;

                            // Priority 0: Manual user mapping
                            const manualGlobalId = Object.keys(mappings).find(k => mappings[k] === el.id);
                            let actualId: string | null = manualGlobalId || null;
                            let matchMethod = manualGlobalId ? "manual" : "";

                            // Priority 1: Mark value from IFC property sets / name parsing
                            if (!actualId && targetMark && markToGlobalIdRef.current[targetMark]) {
                                actualId = markToGlobalIdRef.current[targetMark];
                                matchMethod = "mark-exact";
                            }
                            if (!actualId && targetMarkLower && markToGlobalIdRef.current[targetMarkLower]) {
                                actualId = markToGlobalIdRef.current[targetMarkLower];
                                matchMethod = "mark-lower";
                            }

                            // Priority 2: ifc_guid / Revit Element ID
                            if (!actualId && targetGuid && markToGlobalIdRef.current[targetGuid]) {
                                actualId = markToGlobalIdRef.current[targetGuid];
                                matchMethod = "guid-map";
                            }
                            if (!actualId && targetGuidLower && markToGlobalIdRef.current[targetGuidLower]) {
                                actualId = markToGlobalIdRef.current[targetGuidLower];
                                matchMethod = "guid-lower";
                            }

                            // Priority 3: ifc_guid IS the IFC global ID directly
                            if (!actualId && targetGuid && newViewer.scene.objects[targetGuid]) {
                                actualId = targetGuid;
                                matchMethod = "guid-direct-scene";
                            }
                            if (!actualId && targetGuid && newViewer.metaScene.metaObjects[targetGuid]) {
                                actualId = targetGuid;
                                matchMethod = "guid-direct-meta";
                            }

                            // Priority 4: Partial match on mark string within any metaObject name or scene object ID
                            if (!actualId && targetMarkLower) {
                                const foundMoId = Object.keys(newViewer.metaScene.metaObjects || {}).find(mId => {
                                    const n = (newViewer.metaScene.metaObjects[mId]?.name || "").toLowerCase();
                                    return n.includes(targetMarkLower);
                                });
                                if (foundMoId) {
                                    actualId = foundMoId;
                                    matchMethod = "mark-partial-meta";
                                }
                            }
                            if (!actualId && targetMarkLower && newViewer.scene?.objects) {
                                const foundScId = Object.keys(newViewer.scene.objects).find(sId => sId.toLowerCase().includes(targetMarkLower));
                                if (foundScId) {
                                    actualId = foundScId;
                                    matchMethod = "mark-partial-scene";
                                }
                            }

                            if (actualId && (newViewer.metaScene.metaObjects[actualId] || newViewer.scene.objects[actualId])) {
                                // Log every match to help diagnose cross-floor issues
                                const ifcName = newViewer.metaScene.metaObjects[actualId]?.name || actualId;
                                console.log(`[IfcViewer] MATCH [${matchMethod}] DB: mark="${el.mark}" guid="${el.ifc_guid}" floor="${el.floor}" → IFC: id="${actualId}" name="${ifcName}"`);
                                gMap[actualId] = el;
                                focusIds.push(actualId);
                                const color = COLOR_MAP[el.status] || [0.5, 0.5, 0.5];
                                let idsToColor = [actualId];
                                if (typeof newViewer.metaScene.getObjectIDsInSubtree === 'function') {
                                    const childIds = newViewer.metaScene.getObjectIDsInSubtree(actualId);
                                    if (childIds && childIds.length > 0) idsToColor = childIds;
                                }
                                newViewer.scene.setObjectsColorized(idsToColor, color);
                            } else {
                                if (el.ifc_guid) console.warn(`[IfcViewer] NO MATCH: mark="${el.mark}" ifc_guid="${el.ifc_guid}" floor="${el.floor}"`);
                            }
                        });
                        return { gMap, focusIds };
                    };

                    const { gMap, focusIds } = applyElementColors(currentElements, currentMappings);
                    globalIdToElementRef.current = gMap;
                    mappedObjectIdsRef.current = focusIds;
                    modelReadyRef.current = true;
                    setModelReady(true); // triggers re-render so elements useEffect also re-runs with new elements

                    console.log(`[IfcViewer] Matched ${focusIds.length} / ${currentElements.length} DB elements to IFC objects`);
                    retryFocusCameraOnObjects(newViewer as XeokitViewer, focusIds, model.aabb);
                });

                newViewer.cameraControl.on("picked", (pickResult: any) => {
                    if (!isMounted || thisLoad !== loadGeneration) return;
                    if (!pickResult.entity) return;
                    const globalId = pickResult.entity.id;
                    const element = globalIdToElementRef.current[globalId];
                    if (element) {
                        setSelectedElementData(element);
                        setSelectedObject(pickResult.entity);
                    } else {
                        // Element not mapped to DB! Show basic IFC data
                        const metaObject = newViewer.metaScene.metaObjects[globalId];
                        let displayMark = metaObject?.name || globalId;
                        if (metaObject?.name) {
                            const parts = metaObject.name.split(':').map((p: string) => p.trim()).filter(Boolean);
                            if (parts.length > 0) {
                                const lastPart = parts[parts.length - 1];
                                if (/^\d{5,}$/.test(lastPart)) {
                                    displayMark = lastPart;
                                } else if (parts.length >= 2) {
                                    // Fallback to Mark if no Element ID is found at the end
                                    displayMark = parts[parts.length - 2];
                                }
                            }
                        }
                        
                        setSelectedElementData({
                            id: globalId,
                            mark: displayMark,
                            type: metaObject?.type || "Unknown",
                            floor: "-",
                            status: "Not in DB",
                            project_code: projectId
                        });
                        setSelectedObject(pickResult.entity);
                    }
                });

                newViewer.cameraControl.on("pickedNothing", () => {
                    if (!isMounted || thisLoad !== loadGeneration) return;
                    setSelectedElementData(null);
                    setSelectedObject(null);
                });

                model.on("error", (err: any) => {
                    if (!isMounted || thisLoad !== loadGeneration) return;
                    console.error("XKT model load failed", err);
                    setLoading(false);
                    setError("The 3D model could not be loaded. Please replace the IFC model and let it sync to cloud again.");
                });

                setViewer(newViewer);

                const originalDestroy = newViewer.destroy.bind(newViewer);
                newViewer.destroy = (() => {
                    resizeObserver.disconnect();
                    originalDestroy();
                }) as typeof newViewer.destroy;
            }).catch(err => {
                console.error("Failed to load xeokit", err);
                if (isMounted) setError("Failed to load 3D Viewer engine.");
            });
        };

        checkStatusAndLoad();

        return () => {
            isMounted = false;
            loadGeneration += 1;
            if (statusInterval) clearTimeout(statusInterval);
            if (currentViewer) {
                try {
                    currentViewer.destroy();
                } catch (destroyErr) {
                    console.warn("3D viewer cleanup failed", destroyErr);
                }
            }
            activeViewerRef.current = null;
        };
    }, [projectId, reloadKey]);

    // Re-apply element colors whenever elements or status data changes.
    // Only runs AFTER model.on("loaded") has already built the markToGlobalIdRef map.
    useEffect(() => {
        const xViewer = viewer as XeokitViewer | null;
        if (!xViewer || xViewer !== activeViewerRef.current || loading || !modelReadyRef.current) return;
        
        const globalIdMap: Record<string, ElementData> = {};
        const mappedIdsForFocus: string[] = [];
        
        elements.forEach(el => {
            const targetGuid = el.ifc_guid ? el.ifc_guid.trim() : null;
            const targetMark = el.mark ? el.mark.trim() : null;
            const targetMarkLower = targetMark ? targetMark.toLowerCase() : null;
            const targetGuidLower = targetGuid ? targetGuid.toLowerCase() : null;

            // Priority 0: Manual user mapping
            const manuallyMappedGlobalId = Object.keys(elementMappings).find(key => elementMappings[key] === el.id);
            let actualId: string | null = manuallyMappedGlobalId || null;

            // Priority 1: Mark value from IFC property sets / name parsing
            if (!actualId && targetMark && markToGlobalIdRef.current[targetMark]) {
                actualId = markToGlobalIdRef.current[targetMark];
            }
            if (!actualId && targetMarkLower && markToGlobalIdRef.current[targetMarkLower]) {
                actualId = markToGlobalIdRef.current[targetMarkLower];
            }

            // Priority 2: ifc_guid / Revit Element ID
            if (!actualId && targetGuid && markToGlobalIdRef.current[targetGuid]) {
                actualId = markToGlobalIdRef.current[targetGuid];
            }
            if (!actualId && targetGuidLower && markToGlobalIdRef.current[targetGuidLower]) {
                actualId = markToGlobalIdRef.current[targetGuidLower];
            }

            // Priority 3: ifc_guid IS the IFC global ID directly
            if (!actualId && targetGuid && xViewer.scene.objects[targetGuid]) {
                actualId = targetGuid;
            }
            if (!actualId && targetGuid && xViewer.metaScene.metaObjects[targetGuid]) {
                actualId = targetGuid;
            }

            // Priority 4: Partial match on mark string within any metaObject name or scene object ID
            if (!actualId && targetMarkLower) {
                const foundMoId = Object.keys(xViewer.metaScene.metaObjects || {}).find(mId => {
                    const n = (xViewer.metaScene.metaObjects[mId]?.name || "").toLowerCase();
                    return n.includes(targetMarkLower);
                });
                if (foundMoId) actualId = foundMoId;
            }
            if (!actualId && targetMarkLower && xViewer.scene?.objects) {
                const foundScId = Object.keys(xViewer.scene.objects).find(sId => sId.toLowerCase().includes(targetMarkLower));
                if (foundScId) actualId = foundScId;
            }

            if (actualId && (xViewer.metaScene.metaObjects[actualId] || xViewer.scene.objects[actualId])) {
                globalIdMap[actualId] = el;
                mappedIdsForFocus.push(actualId);
                const color = COLOR_MAP[el.status] || [0.5, 0.5, 0.5];
                let idsToColor = [actualId];
                if (typeof xViewer.metaScene.getObjectIDsInSubtree === 'function') {
                    const childIds = xViewer.metaScene.getObjectIDsInSubtree(actualId);
                    if (childIds && childIds.length > 0) idsToColor = childIds;
                }
                xViewer.scene.setObjectsColorized(idsToColor, color);
            }
        });
        globalIdToElementRef.current = globalIdMap;
        mappedObjectIdsRef.current = mappedIdsForFocus;

    }, [elements, viewer, loading, elementMappings, modelReady]);

    const handleSearch = () => {
        if (!viewer || viewer !== activeViewerRef.current || !searchQuery) return;
        const query = searchQuery.toLowerCase();
        
        let foundId = null;
        
        // 1. Try exact match first
        if (markToGlobalIdRef.current[searchQuery]) {
            foundId = markToGlobalIdRef.current[searchQuery];
        } else {
            // 2. Try partial case-insensitive match on mark/name
            const matchingMark = Object.keys(markToGlobalIdRef.current).find(m => m.toLowerCase().includes(query));
            if (matchingMark) {
                foundId = markToGlobalIdRef.current[matchingMark];
            } else {
                // 3. Try partial match on element type (assembly type)
                const matchingElement = elements.find(e => e.type?.toLowerCase().includes(query) || e.mark?.toLowerCase().includes(query));
                if (matchingElement) {
                    foundId = markToGlobalIdRef.current[matchingElement.mark];
                } else {
                    // 4. Fallback: Search all raw IFC metadata directly
                    const metaObjId = Object.keys(viewer.metaScene.metaObjects).find(id => {
                        const mo = viewer.metaScene.metaObjects[id];
                        // Ensure it's a visible object in the scene
                        if (!viewer.scene.objects[id]) return false;
                        return mo.type?.toLowerCase().includes(query) || mo.name?.toLowerCase().includes(query);
                    });
                    if (metaObjId) foundId = metaObjId;
                }
            }
        }

        if (foundId) {
            const sceneObj = viewer.scene.objects[foundId];
            if (sceneObj) {
                // Deselect everything else first
                viewer.scene.setObjectsSelected(viewer.scene.objectIds, false);
                
                viewer.cameraFlight.flyTo({ aabb: sceneObj.aabb, duration: 0.8 });
                sceneObj.selected = true;
                const element = globalIdToElementRef.current[foundId];
                
                if (element) {
                    setSelectedElementData(element);
                } else {
                    const metaObject = viewer.metaScene.metaObjects[foundId];
                    let displayMark = metaObject?.name || foundId;
                    if (metaObject?.name) {
                        const parts = metaObject.name.split(':').map((p: string) => p.trim()).filter(Boolean);
                        if (parts.length > 0) {
                            const lastPart = parts[parts.length - 1];
                            if (/^\d{5,}$/.test(lastPart)) {
                                displayMark = lastPart;
                            } else if (parts.length >= 2) {
                                displayMark = parts[parts.length - 2];
                            }
                        }
                    }
                    
                    setSelectedElementData({
                        id: foundId,
                        mark: displayMark,
                        type: metaObject?.type || "Unknown",
                        floor: "-",
                        status: "Not in DB",
                        project_code: projectId
                    });
                }
            }
        } else {
            toast.error(`No assembly or mark found matching "${searchQuery}"`);
        }
    };

    useEffect(() => {
        if (!viewer || viewer !== activeViewerRef.current) return;
        // Don't apply floor filter until the model has loaded and elements have been mapped
        if (!modelReady) return;
        
        // Check for elements missing floor values to help debug data issues
        elements.forEach(el => {
            if (el.floor === null || el.floor === undefined || el.floor === "") {
                console.warn(`[IfcViewer] Warning: Element missing floor value: ${el.mark} (ifc_guid: ${el.ifc_guid})`);
            }
        });

        const allMappedIds = Object.keys(globalIdToElementRef.current);
        
        // Diagnostic: log all unique floor values in matched elements
        const floorValues = [...new Set(allMappedIds.map(id => globalIdToElementRef.current[id]?.floor))];
        console.log(`[IfcViewer] Floor filter: selectedFloor="${selectedFloor}", mapped=${allMappedIds.length}, unique floors in data:`, floorValues);
        
        // Reset everything to visible and not x-rayed first
        viewer.scene.setObjectsVisible(viewer.scene.objectIds, true);
        viewer.scene.setObjectsXRayed(viewer.scene.objectIds, false);
        
        if (isolatedStatus === "All" && selectedFloor === "All") {
            retryFocusCameraOnObjects(viewer as XeokitViewer, mappedObjectIdsRef.current, viewer.scene.aabb, 6);
            return;
        }

        // Apply Floor Filter -> Hide non-matching floors
        let visibleMappedIds = allMappedIds;
        if (selectedFloor !== "All") {
            const selFloorLower = selectedFloor.trim().toLowerCase();
            const floorGeomSet = new Set<string>();

            // --- Tier 1: Geometries from Mapped DB Elements for this floor ---
            const matchingDbElements = allMappedIds.filter(id => {
                const el = globalIdToElementRef.current[id];
                if (!el) return false;
                const elFloor = (el.floor || "").trim().toLowerCase();
                const elMark = (el.mark || "").trim().toLowerCase();
                return elFloor === selFloorLower || 
                       elFloor.includes(selFloorLower) || 
                       selFloorLower.includes(elFloor) ||
                       elMark.includes(`-${selFloorLower}-`) ||
                       elMark.startsWith(`${selFloorLower}-`);
            });
            visibleMappedIds = matchingDbElements;

            matchingDbElements.forEach(id => {
                const childIds = expandToSceneObjectIds(viewer as XeokitViewer, [id]);
                childIds.forEach(cId => floorGeomSet.add(cId));
            });

            // --- Tier 2: Native IFC Storey / Spatial Hierarchy (`IfcBuildingStorey`) ---
            if (viewer.metaScene?.metaObjects) {
                const storeys = Object.values(viewer.metaScene.metaObjects).filter((mo: any) => mo.type === "IfcBuildingStorey");
                storeys.forEach((storey: any) => {
                    const sName = (storey.name || "").toLowerCase().trim();
                    const normStorey = normalizeFloorName(storey.name).toLowerCase();
                    const isStoreyMatch = 
                        normStorey === selFloorLower ||
                        sName === selFloorLower ||
                        sName.includes(selFloorLower) ||
                        (selFloorLower === "1f" && (sName.includes("level 1") || sName.includes("floor 1") || sName.includes("first"))) ||
                        (selFloorLower === "2f" && (sName.includes("level 2") || sName.includes("floor 2") || sName.includes("second"))) ||
                        (selFloorLower === "3f" && (sName.includes("level 3") || sName.includes("floor 3") || sName.includes("third"))) ||
                        (selFloorLower === "4f" && (sName.includes("level 4") || sName.includes("floor 4") || sName.includes("fourth"))) ||
                        ((selFloorLower === "gf" || selFloorLower === "ground floor") && (sName.includes("ground") || sName.includes("level 0") || sName.includes("gf")));

                    if (isStoreyMatch) {
                        const storeyGeom = expandToSceneObjectIds(viewer as XeokitViewer, [storey.id]);
                        storeyGeom.forEach(gId => floorGeomSet.add(gId));
                    }
                });
            }

            // --- Tier 3: IFC 3D Objects & MetaObjects containing floor marker in name/mark ---
            if (viewer.metaScene?.metaObjects) {
                Object.values(viewer.metaScene.metaObjects).forEach((mo: any) => {
                    const nameLower = (mo.name || "").toLowerCase();
                    const idLower = (mo.id || "").toLowerCase();
                    const hasFloorTag = 
                        nameLower.includes(`-${selFloorLower}-`) ||
                        nameLower.includes(`:${selFloorLower}:`) ||
                        idLower.includes(`-${selFloorLower}-`);
                    if (hasFloorTag) {
                        const objGeom = expandToSceneObjectIds(viewer as XeokitViewer, [mo.id]);
                        objGeom.forEach(gId => floorGeomSet.add(gId));
                    }
                });
            }
            if (viewer.scene?.objects) {
                Object.keys(viewer.scene.objects).forEach(sId => {
                    const sIdLower = sId.toLowerCase();
                    if (sIdLower.includes(`-${selFloorLower}-`) || sIdLower.includes(`_${selFloorLower}_`)) {
                        floorGeomSet.add(sId);
                    }
                });
            }

            const validFloorGeometries = Array.from(floorGeomSet).filter(id => viewer.scene.objects[id]);

            // --- Tier 4: Apply Visibility with Safety Fallback (Never leave blank screen) ---
            if (validFloorGeometries.length > 0) {
                viewer.scene.setObjectsVisible(viewer.scene.objectIds, false);
                viewer.scene.setObjectsVisible(validFloorGeometries, true);
                
                // Camera Fly-To: smoothly frame the selected floor
                const aabb = viewer.scene.getAABB(validFloorGeometries);
                if (isValidAABB(aabb)) {
                    viewer.cameraFlight.flyTo({ aabb, duration: 0.8, fitFOV: 65 });
                }
            } else {
                console.warn(`[IfcViewer] Floor filter: No 3D objects found for floor "${selectedFloor}". Keeping model visible.`);
                viewer.scene.setObjectsVisible(viewer.scene.objectIds, true);
                toast.info(`No specific 3D elements detected for "${selectedFloor}". Showing full building view.`);
            }
        }

        // Apply Status Filter -> X-Ray non-matching statuses within the visible set
        if (isolatedStatus !== "All") {
            const matchingStatusMappedIds = visibleMappedIds.filter(id => globalIdToElementRef.current[id]?.status === isolatedStatus);
            
            const visibleGeom = expandToSceneObjectIds(viewer as XeokitViewer, visibleMappedIds);
            const matchingStatusGeom = expandToSceneObjectIds(viewer as XeokitViewer, matchingStatusMappedIds);
            
            viewer.scene.setObjectsXRayed(visibleGeom, true);
            viewer.scene.setObjectsXRayed(matchingStatusGeom, false);
        }

        // Focus camera on remaining visible elements if no floor filter was applied
        if (selectedFloor === "All" && visibleMappedIds.length > 0) {
            focusCameraOnObjects(viewer as XeokitViewer, visibleMappedIds, 0.6);
        }
    }, [isolatedStatus, selectedFloor, viewer, elements, modelReady]);

    useEffect(() => {
        if (!viewer || viewer !== activeViewerRef.current) return;
        
        if (viewMode === "2d") {
            viewer.camera.projection = "ortho";
            if (viewer.cameraControl) {
                viewer.cameraControl.navMode = "planView";
            }
            
            const aabb = viewer.scene.aabb;
            const centerX = (aabb[0] + aabb[3]) / 2;
            const centerZ = (aabb[2] + aabb[5]) / 2;
            const maxY = aabb[4] || 100;
            
            viewer.cameraFlight.flyTo({
                eye: [centerX, maxY + 50, centerZ],
                look: [centerX, 0, centerZ],
                up: [0, 0, -1],
                duration: 0.8
            });
        } else {
            viewer.camera.projection = "perspective";
            if (viewer.cameraControl) {
                viewer.cameraControl.navMode = "orbit";
            }
            retryFocusCameraOnObjects(viewer as XeokitViewer, mappedObjectIdsRef.current, viewer.scene.aabb, 6);
        }
    }, [viewMode, viewer]);

    const handlePan = (direction: "up" | "down" | "left" | "right") => {
        if (!viewer || viewer !== activeViewerRef.current) return;
        const amount = 2;
        const eye = [...viewer.camera.eye];
        const look = [...viewer.camera.look];
        
        if (direction === "up") { eye[1]+=amount; look[1]+=amount; }
        if (direction === "down") { eye[1]-=amount; look[1]-=amount; }
        if (direction === "left") { eye[0]-=amount; look[0]-=amount; }
        if (direction === "right") { eye[0]+=amount; look[0]+=amount; }
        
        viewer.camera.eye = eye;
        viewer.camera.look = look;
    };

    const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const lower = file.name.toLowerCase();
        const isXkt = lower.endsWith('.xkt');
        const isIfc = lower.endsWith('.ifc');
        if (!isIfc && !isXkt) {
            toast.error("Please upload a .ifc or pre-converted .xkt file.");
            return;
        }

        setUploading(true);
        setUploadPhase("uploading");
        setProgressPct(5);
        setError(null);

        // Pre-converted .xkt files can be uploaded directly to cloud storage from
        // any device (PC, mobile, hosted preview) — no local converter needed.
        if (isXkt) {
            try {
                setProgressPct(40);
                const { error: upErr } = await supabase.storage
                    .from(CLOUD_MODEL_BUCKET)
                    .upload(`${projectId}/model.xkt`, file, { upsert: true, contentType: 'application/octet-stream' });
                if (upErr) throw new Error(upErr.message);
                setProgressPct(100);
                toast.success("XKT model uploaded to cloud — viewable on all devices.");
                setReloadKey(prev => prev + 1);
            } catch (err: any) {
                console.error("XKT upload error:", err);
                setError(err?.message || "Failed to upload XKT file to cloud storage.");
                toast.error(err?.message || "XKT upload failed.");
                setUploading(false);
                setUploadPhase(null);
                setProgressPct(0);
            } finally {
                if (fileInputRef.current) fileInputRef.current.value = '';
            }
            return;
        }

        // Try local server conversion first if running in local development
        const localConverterOrigin = getLocalConverterOrigin();
        if (localConverterOrigin) {
            try {
                setUploadPhase("converting");
                setProgressPct(10);
                setEstimatedTimeLeft(Math.max(5, Math.round(file.size / (1.5 * 1024 * 1024)))); // Estimate based on local server speed (~1.5MB/s)

                const formData = new FormData();
                formData.append('file', file);

                let pollInterval: ReturnType<typeof setInterval>;
                const startStatusPolling = () => {
                    pollInterval = setInterval(async () => {
                        try {
                            const res = await fetch(`${localConverterOrigin}/api/convert/status/${projectId}`, { cache: "no-store" });
                            if (res.ok) {
                                const data = await res.json();
                                if (data.status === 'converting') {
                                    setProgressPct(data.progressPct);
                                    setEstimatedTimeLeft(data.estimatedTimeLeft);
                                }
                            }
                        } catch {
                            // ignore status check failure
                        }
                    }, 1000);
                };

                startStatusPolling();

                // Send POST request to local server. Blocks until done.
                const response = await fetch(`${localConverterOrigin}/api/convert/${projectId}`, {
                    method: 'POST',
                    body: formData,
                });

                clearInterval(pollInterval!);

                if (!response.ok) {
                    const errData = await response.json().catch(() => ({}));
                    throw new Error(errData.error || "Local server conversion failed.");
                }

                setProgressPct(100);
                setEstimatedTimeLeft(null);
                toast.success("IFC converted successfully on local server!");
                setReloadKey(prev => prev + 1);
                
                if (fileInputRef.current) fileInputRef.current.value = '';
                return;
            } catch (err: any) {
                console.warn("Local converter failed or unreachable. Falling back to browser worker...", err);
                toast.info("Local server offline or failed. Falling back to browser conversion (might take longer)...");
                // Reset state before browser fallback
                setProgressPct(0);
                setEstimatedTimeLeft(null);
            }
        }

        // Browser-based IFC → XKT conversion (web-ifc WASM) using a background worker
        // to prevent the browser from freezing and becoming unresponsive.
        try {
            setUploadPhase("converting");
            setProgressPct(15);
            const ifcBuffer = await file.arrayBuffer();
            setProgressPct(20);

            const worker = new Worker(
                new URL('../../lib/ifc-converter.worker.ts', import.meta.url),
                { type: 'module' }
            );

            const conversionPromise = new Promise<ArrayBuffer>((resolve, reject) => {
                worker.onmessage = (e) => {
                    const data = e.data;
                    if (data.type === 'progress') {
                        console.log("[Worker Progress]", data.message);
                    } else if (data.type === 'success') {
                        resolve(data.xktBuffer);
                    } else if (data.type === 'error') {
                        reject(new Error(data.error));
                    }
                };
                worker.onerror = (err) => {
                    reject(new Error(err.message || "Worker error occurred during conversion."));
                };
                // Post the buffer to the worker as a transferable object to avoid copy overhead
                worker.postMessage({ ifcBuffer }, [ifcBuffer]);
            });

            const startTime = Date.now();
            const estimatedTotalSeconds = Math.max(5, Math.round(file.size / (150 * 1024)));
            setEstimatedTimeLeft(estimatedTotalSeconds);

            const nudge = setInterval(() => {
                const elapsedSeconds = (Date.now() - startTime) / 1000;
                // Asymptotic curve approaching 90% to prevent the progress bar from freezing at a flat value
                const progress = 20 + 70 * (1 - Math.exp(-elapsedSeconds / (estimatedTotalSeconds * 0.8)));
                setProgressPct(Math.min(89, Math.round(progress)));
                
                // Decrement estimated time remaining
                const remaining = Math.max(1, Math.round(estimatedTotalSeconds - elapsedSeconds));
                setEstimatedTimeLeft(remaining);
            }, 500);

            let xktBuffer: ArrayBuffer;
            try {
                xktBuffer = await conversionPromise;
            } finally {
                clearInterval(nudge);
                setEstimatedTimeLeft(null);
                worker.terminate();
            }

            setProgressPct(90);
            const xktBlob = new Blob([xktBuffer], { type: "application/octet-stream" });
            if (!xktBlob.size) throw new Error("Conversion produced an empty XKT file.");

            const { error: upErr } = await supabase.storage
                .from(CLOUD_MODEL_BUCKET)
                .upload(`${projectId}/model.xkt`, xktBlob, { upsert: true, contentType: 'application/octet-stream' });
            if (upErr) throw new Error(`Cloud upload failed: ${upErr.message}`);

            setProgressPct(100);
            toast.success("IFC converted in worker and synced to cloud — viewable on all devices.");
            setReloadKey(prev => prev + 1);
        } catch (err: any) {
            console.error("Browser IFC conversion error:", err);
            setError(err?.message || "Failed to convert the IFC file in the browser.");
            toast.error(err?.message || "IFC conversion failed.");
            setUploading(false);
            setUploadPhase(null);
            setProgressPct(0);
            setEstimatedTimeLeft(null);
        } finally {
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const formatTime = (seconds: number | null) => {
        if (seconds === null) return "";
        if (seconds < 60) return `${Math.round(seconds)}s`;
        const m = Math.floor(seconds / 60);
        const s = Math.round(seconds % 60);
        return `${m}m ${s}s`;
    };

    return (
        <div ref={containerRef} className="relative w-full h-[600px] min-h-[600px] border border-border rounded-sm overflow-hidden bg-background">
            {loading && !uploading && (
                <div className="absolute inset-0 flex items-center justify-center bg-background/50 z-10 text-sm text-muted-foreground">
                    <div className="flex flex-col items-center gap-2">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        <div>Loading 3D Model...</div>
                    </div>
                </div>
            )}
            
            {uploading && (
                <div className="absolute inset-0 flex items-center justify-center bg-background/80 z-20 text-sm text-muted-foreground backdrop-blur-sm">
                    <div className="flex flex-col items-center gap-4 bg-card p-6 rounded-md shadow-lg border border-border max-w-sm text-center w-80">
                        <Loader2 className="h-8 w-8 animate-spin text-primary" />
                        <div className="w-full">
                            <div className="font-semibold text-foreground mb-1">
                                {uploadPhase === "uploading" ? "Uploading IFC File..." : "Converting to XKT..."}
                            </div>
                            <div className="text-xs opacity-80 mb-3 flex justify-between px-1">
                                <span>{progressPct}%</span>
                                {uploadPhase === "converting" && estimatedTimeLeft !== null && (
                                    <span>Est. ~{formatTime(estimatedTimeLeft)}</span>
                                )}
                            </div>
                            <div className="w-full bg-muted rounded-full h-2 overflow-hidden border border-border">
                                <div 
                                    className="bg-primary h-full transition-all duration-300 ease-linear" 
                                    style={{ width: `${progressPct}%` }}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}
            
            {error && !uploading && (
                <div className="absolute inset-0 flex items-center justify-center bg-background z-10">
                    <div className="bg-muted/30 px-8 py-8 rounded-md text-sm border border-border text-center max-w-md flex flex-col items-center shadow-sm">
                        <div className="font-semibold mb-2 text-foreground text-base">{error}</div>
                        {projectId !== "all" && (
                            <div className="text-xs text-muted-foreground opacity-80 break-all mb-6">
                                Upload a <span className="mono">.ifc</span> or <span className="mono">.xkt</span> file for project <span className="mono">{projectId}</span>. IFC files are converted to XKT in your browser (no server needed) and saved to cloud storage, so the model opens on every device.
                            </div>
                        )}
                        
                        <input 
                            type="file" 
                            accept=".ifc,.xkt" 
                            className="hidden" 
                            ref={fileInputRef}
                            onChange={handleFileUpload}
                        />
                        <Button 
                            onClick={() => fileInputRef.current?.click()}
                            className="gap-2"
                        >
                            <UploadCloud className="h-4 w-4" />
                            Upload IFC / XKT File
                        </Button>
                    </div>
                </div>
            )}

            <canvas 
                ref={canvasRef} 
                className="block size-full touch-none bg-slate-100 dark:bg-[#0f172a]"
            />

            {!error && !uploading && (
                <>
                    <div className="absolute top-4 left-4 z-10 pointer-events-auto">
                        <input 
                            type="file" 
                            accept=".ifc,.xkt" 
                            className="hidden" 
                            ref={fileInputRef}
                            onChange={handleFileUpload}
                        />
                        <Button 
                            variant="outline" 
                            size="sm" 
                            className="gap-2 bg-card/90 backdrop-blur-sm shadow-sm text-xs h-8"
                            onClick={() => fileInputRef.current?.click()}
                        >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Replace Model
                        </Button>
                    </div>
                    <div className="absolute top-4 right-4 flex flex-col gap-2 w-72 pointer-events-none z-10">
                        <div className="bg-card/90 backdrop-blur-sm border border-border rounded-sm p-3 shadow-sm pointer-events-auto flex flex-col gap-2">
                            <Select value={selectedFloor} onValueChange={setSelectedFloor}>
                                <SelectTrigger className="h-8 text-xs bg-background w-full">
                                    <SelectValue placeholder="Filter by Floor" />
                                </SelectTrigger>
                                <SelectContent>
                                    {uniqueFloors.map(f => (
                                        <SelectItem key={f} value={f}>{f === "All" ? "All Floors" : `Floor: ${f}`}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <div className="flex gap-2">
                                <Input 
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                                    placeholder="Search Assembly or Mark..."
                                    className="h-8 text-xs bg-background"
                                />
                                <Button size="sm" className="h-8 px-2" onClick={handleSearch}>
                                    <Search className="w-4 h-4" />
                                </Button>
                            </div>
                        </div>

                        {selectedElementData && (
                            <div className="bg-card/90 backdrop-blur-sm border border-border rounded-sm p-4 shadow-sm pointer-events-auto relative">
                                <button 
                                    className="absolute top-2 right-2 text-muted-foreground hover:text-foreground"
                                    onClick={() => setSelectedElementData(null)}
                                >
                                    <X className="w-4 h-4" />
                                </button>
                                <h4 className="font-semibold text-sm mb-3">Element Details</h4>
                                <div className="space-y-2 text-xs">
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">Mark:</span>
                                        <span className="font-mono">{selectedElementData.mark}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">Type:</span>
                                        <span>{selectedElementData.type}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">Floor:</span>
                                        <span className="font-mono">{selectedElementData.floor}</span>
                                    </div>
                                    <div className="flex justify-between items-center mt-3 pt-3 border-t border-border">
                                        <span className="text-muted-foreground">Status:</span>
                                        {onStatusChange && selectedElementData.status !== "Not in DB" ? (
                                            <Select 
                                                value={selectedElementData.status} 
                                                onValueChange={(val) => {
                                                    setSelectedElementData({...selectedElementData, status: val});
                                                    onStatusChange(selectedElementData.id, val);
                                                }}
                                            >
                                                <SelectTrigger className="h-7 w-[130px] text-xs">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Not Started">Not Started</SelectItem>
                                                    <SelectItem value="In Production">In Production</SelectItem>
                                                    <SelectItem value="Casted">Casted</SelectItem>
                                                    <SelectItem value="Dispatched">Dispatched</SelectItem>
                                                    <SelectItem value="Erected">Erected</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        ) : (
                                            <StatusBadge status={selectedElementData.status} />
                                        )}
                                    </div>
                                    
                                    {selectedElementData.status === "Not in DB" && (
                                        <div className="flex justify-between items-center mt-3 pt-3 border-t border-border">
                                            <span className="text-muted-foreground font-medium text-primary">Map to Database:</span>
                                            <Select 
                                                onValueChange={(val) => {
                                                    const newMappings = { ...elementMappings, [selectedElementData.id]: val };
                                                    setElementMappings(newMappings);
                                                    toast.success("Successfully mapped 3D Element to Database!");
                                                    
                                                    const mappedEl = elements.find(e => e.id === val);
                                                    if (mappedEl) {
                                                        setSelectedElementData(mappedEl);
                                                    }
                                                }}
                                            >
                                                <SelectTrigger className="h-7 w-[130px] text-xs border-dashed border-primary bg-primary/5">
                                                    <SelectValue placeholder="Select Assembly..." />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {elements.map(e => (
                                                        <SelectItem key={e.id} value={e.id}>{e.mark}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="absolute bottom-20 right-4 flex flex-col items-center gap-1 z-10 bg-card/90 backdrop-blur-sm p-1.5 rounded-md border border-border shadow-sm pointer-events-auto">
                        <div className="text-[9px] uppercase font-semibold text-muted-foreground mb-1">Pan View</div>
                        <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => handlePan("up")}><ArrowUp className="w-4 h-4"/></Button>
                        <div className="flex gap-1">
                            <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => handlePan("left")}><ArrowLeft className="w-4 h-4"/></Button>
                            <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => handlePan("down")}><ArrowDown className="w-4 h-4"/></Button>
                            <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => handlePan("right")}><ArrowRight className="w-4 h-4"/></Button>
                        </div>
                    </div>

                    <div className="absolute bottom-4 left-0 right-0 flex justify-center pointer-events-none z-10">
                        <div className="bg-card/90 backdrop-blur-sm border border-border rounded-full px-5 py-2.5 shadow-sm pointer-events-auto flex items-center gap-5 text-xs font-medium">
                            <span className="text-muted-foreground uppercase tracking-wider text-[10px]">Isolate:</span>
                            <button onClick={() => setIsolatedStatus("All")} className={isolatedStatus === "All" ? "text-primary" : "hover:text-primary transition-colors"}>All</button>
                            <button onClick={() => setIsolatedStatus("Casted")} className={`flex items-center gap-1.5 hover:text-primary transition-colors ${isolatedStatus === "Casted" ? "text-primary" : ""}`}>
                                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: `rgb(${COLOR_MAP["Casted"].map(c => c*255).join(',')})` }}></span> Casted
                            </button>
                            <button onClick={() => setIsolatedStatus("Dispatched")} className={`flex items-center gap-1.5 hover:text-primary transition-colors ${isolatedStatus === "Dispatched" ? "text-primary" : ""}`}>
                                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: `rgb(${COLOR_MAP["Dispatched"].map(c => c*255).join(',')})` }}></span> Dispatched
                            </button>
                            <button onClick={() => setIsolatedStatus("Erected")} className={`flex items-center gap-1.5 hover:text-primary transition-colors ${isolatedStatus === "Erected" ? "text-primary" : ""}`}>
                                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: `rgb(${COLOR_MAP["Erected"].map(c => c*255).join(',')})` }}></span> Erected
                            </button>
                            <button onClick={() => setIsolatedStatus("In Production")} className={`flex items-center gap-1.5 hover:text-primary transition-colors ${isolatedStatus === "In Production" ? "text-primary" : ""}`}>
                                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: `rgb(${COLOR_MAP["In Production"].map(c => c*255).join(',')})` }}></span> In Prod
                            </button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
