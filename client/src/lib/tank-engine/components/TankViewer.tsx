import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TankParameters } from "../types";
import {
  createWallGeometry,
  createBaseGeometry,
  createRoofGeometry,
  createNozzleGeometries,
} from "../geometry";

interface TankViewerProps {
  params: TankParameters;
  viewMode: "solid" | "rebar" | "cutaway";
}

export const TankViewer: React.FC<TankViewerProps> = ({ params, viewMode }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const concreteGroupRef = useRef<THREE.Group | null>(null);
  const rebarGroupRef = useRef<THREE.Group | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const isInitialRef = useRef(true);
  const lastCapacityRef = useRef(params.capacityLiters);

  if (lastCapacityRef.current !== params.capacityLiters) {
    isInitialRef.current = true;
    lastCapacityRef.current = params.capacityLiters;
  }

  // Initialize scene
  useEffect(() => {
    if (!containerRef.current) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf8fafc); // Clean off-white background (Slate-50)
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      45,
      containerRef.current.clientWidth / containerRef.current.clientHeight,
      0.1,
      100
    );
    camera.position.set(10, 8, 12);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.localClippingEnabled = true; // Essential for cutaway
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 + 0.1;
    controls.minDistance = 3;
    controls.maxDistance = 45;
    // Focus camera target at the center height of the tank
    controls.target.set(0, params.height / 2, 0);
    controlsRef.current = controls;

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.65); // Brighter ambient
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.85);
    dirLight.position.set(12, 18, 12);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0xbac8de, 0.45); // Soft blue-gray fill light
    fillLight.position.set(-12, 6, -12);
    scene.add(fillLight);

    // Visible grid lines against light background
    const gridHelper = new THREE.GridHelper(35, 35, 0x94a3b8, 0xe2e8f0);
    gridHelper.position.y = - (params.baseThickness / 1000) - 0.01;
    scene.add(gridHelper);

    const concreteGroup = new THREE.Group();
    const rebarGroup = new THREE.Group();
    scene.add(concreteGroup);
    scene.add(rebarGroup);
    concreteGroupRef.current = concreteGroup;
    rebarGroupRef.current = rebarGroup;

    const handleResize = () => {
      if (!containerRef.current || !rendererRef.current) return;
      const width = containerRef.current.clientWidth;
      const height = containerRef.current.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      rendererRef.current.setSize(width, height);
    };
    window.addEventListener("resize", handleResize);

    const animate = () => {
      animationFrameRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.removeEventListener("resize", handleResize);
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      controls.dispose();
      renderer.dispose();
      if (containerRef.current && renderer.domElement) {
        containerRef.current.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Update geometry & rebar cage elements
  useEffect(() => {
    const scene = sceneRef.current;
    const concreteGroup = concreteGroupRef.current;
    const rebarGroup = rebarGroupRef.current;

    if (!scene || !concreteGroup || !rebarGroup) return;

    const cleanGroup = (group: THREE.Group) => {
      while (group.children.length > 0) {
        const obj = group.children[0];
        group.remove(obj);
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      }
    };

    cleanGroup(concreteGroup);
    cleanGroup(rebarGroup);

    const clippingPlanes: THREE.Plane[] = [];
    if (viewMode === "cutaway") {
      // Slices model to expose the interior rebar cage
      clippingPlanes.push(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0.2));
    }

    const concreteMaterial = new THREE.MeshStandardMaterial({
      color: 0x94a3b8, // Slate-400 concrete look
      roughness: 0.75,
      metalness: 0.15,
      side: THREE.DoubleSide,
      clippingPlanes: clippingPlanes,
      clipShadows: true,
      transparent: viewMode === "rebar",
      opacity: viewMode === "rebar" ? 0.05 : 1.0,
    });

    const nozzleMaterial = new THREE.MeshStandardMaterial({
      color: 0x475569, // Metallic dark nozzle
      roughness: 0.35,
      metalness: 0.85,
      clippingPlanes: clippingPlanes,
      transparent: viewMode === "rebar",
      opacity: viewMode === "rebar" ? 0.05 : 1.0,
    });

    const rebarMaterial = new THREE.MeshStandardMaterial({
      color: 0xf97316, // Safety orange rebar (high visual contrast)
      roughness: 0.35,
      metalness: 0.95,
    });

    // 1. Concrete Geometries
    const baseGeom = createBaseGeometry(params);
    const wallGeom = createWallGeometry(params);
    const roofGeom = createRoofGeometry(params);
    const nozzleGeoms = createNozzleGeometries(params);

    const baseMesh = new THREE.Mesh(baseGeom, concreteMaterial);
    baseMesh.receiveShadow = true;
    baseMesh.castShadow = true;
    concreteGroup.add(baseMesh);

    const wallMesh = new THREE.Mesh(wallGeom, concreteMaterial);
    wallMesh.receiveShadow = true;
    wallMesh.castShadow = true;
    concreteGroup.add(wallMesh);

    if (roofGeom) {
      const roofMesh = new THREE.Mesh(roofGeom, concreteMaterial);
      roofMesh.receiveShadow = true;
      roofMesh.castShadow = true;
      concreteGroup.add(roofMesh);
    }

    nozzleGeoms.forEach((geom) => {
      const nozzleMesh = new THREE.Mesh(geom, nozzleMaterial);
      nozzleMesh.castShadow = true;
      nozzleMesh.receiveShadow = true;
      concreteGroup.add(nozzleMesh);
    });

    // 2. High-Performance Rebar Cage Visualization (Instanced Mesh)
    const {
      length: tankL,
      width: tankW,
      height,
      wallThickness,
      manholeSize,
      concreteCover,
      verticalBarDia,
      verticalBarSpacing,
      hoopBarDia,
      hoopBarSpacing,
      baseMeshDia,
      baseMeshSpacing,
    } = params;

    const tWallM = wallThickness / 1000;
    const coverM = concreteCover / 1000;
    const vBarRad = verticalBarDia / 2000;
    const hoopBarRad = hoopBarDia / 2000;
    const baseBarRad = baseMeshDia / 2000;
    const mSizeM = manholeSize / 1000;

    const halfL_inner = tankL / 2;
    const halfW_inner = tankW / 2;
    const halfL_outer = halfL_inner + tWallM;
    const halfW_outer = halfW_inner + tWallM;

    // --- Instanced Mesh A: Vertical Wall Rebar ---
    const verticalDevLength = 50 * (verticalBarDia / 1000);
    const verticalCutLength = height + verticalDevLength + 0.15;
    
    // Vertical rebar coordinate lists
    const vPositions: THREE.Vector3[] = [];
    const spacingM = verticalBarSpacing / 1000;

    // Inner & outer layers offset
    const innerOffsets = { x: halfL_inner - coverM, z: halfW_inner - coverM };
    const outerOffsets = { x: halfL_outer - coverM, z: halfW_outer - coverM };

    // Function to push vertical coordinates along a wall face line
    const addWallVerticals = (startCoord: number, endCoord: number, constantOffset: number, isAlongX: boolean, isInner: boolean) => {
      for (let c = startCoord; c <= endCoord; c += spacingM) {
        if (isAlongX) {
          vPositions.push(new THREE.Vector3(c, 0, constantOffset));
        } else {
          vPositions.push(new THREE.Vector3(constantOffset, 0, c));
        }
      }
    };

    // Walls along Length (X direction)
    addWallVerticals(-halfL_inner, halfL_inner, innerOffsets.z, true, true);   // Inner Front
    addWallVerticals(-halfL_inner, halfL_inner, -innerOffsets.z, true, true);  // Inner Back
    addWallVerticals(-halfL_outer, halfL_outer, outerOffsets.z, true, false);  // Outer Front
    addWallVerticals(-halfL_outer, halfL_outer, -outerOffsets.z, true, false); // Outer Back

    // Walls along Width (Z direction)
    addWallVerticals(-halfW_inner, halfW_inner, innerOffsets.x, false, true);   // Inner Right
    addWallVerticals(-halfW_inner, halfW_inner, -innerOffsets.x, false, true);  // Inner Left
    addWallVerticals(-halfW_outer, halfW_outer, outerOffsets.x, false, false);  // Outer Right
    addWallVerticals(-halfW_outer, halfW_outer, -outerOffsets.x, false, false); // Outer Left

    const totalVInstances = vPositions.length;
    const vRebarGeom = new THREE.CylinderGeometry(vBarRad, vBarRad, verticalCutLength, 8);
    const vInstancedMesh = new THREE.InstancedMesh(vRebarGeom, rebarMaterial, totalVInstances);
    vInstancedMesh.castShadow = true;

    const dummyObj = new THREE.Object3D();
    vPositions.forEach((pos, idx) => {
      dummyObj.position.set(pos.x, (height - verticalDevLength) / 2, pos.z);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.set(1, 1, 1);
      dummyObj.updateMatrix();
      vInstancedMesh.setMatrixAt(idx, dummyObj.matrix);
    });

    vInstancedMesh.instanceMatrix.needsUpdate = true;
    rebarGroup.add(vInstancedMesh);

    // --- Instanced Mesh B: Horizontal wrapping link ties (4 side segments per loop) ---
    const hoopSpacingM = hoopBarSpacing / 1000;
    const ringCount = Math.ceil((height - 2 * coverM) / hoopSpacingM) + 1;
    // 4 cylinder bars per link * 2 layers (Inner + Outer) * ringCount
    const totalHoopInstances = ringCount * 2 * 4;

    const hoopUnitGeom = new THREE.CylinderGeometry(hoopBarRad, hoopBarRad, 1, 6);
    // Orient cylinder horizontally (lying flat) along X axis
    hoopUnitGeom.rotateZ(Math.PI / 2);

    const hoopInstanced = new THREE.InstancedMesh(hoopUnitGeom, rebarMaterial, totalHoopInstances);
    hoopInstanced.castShadow = true;
    let hIndex = 0;

    // Loop through height levels to draw link rings
    for (let r = 0; r < ringCount; r++) {
      const y = coverM + r * hoopSpacingM;

      // Outer Link dimensions (slightly smaller than outer wall coordinates)
      const outerL = (halfL_outer - coverM) * 2;
      const outerW = (halfW_outer - coverM) * 2;
      const ox = halfL_outer - coverM;
      const oz = halfW_outer - coverM;

      // 4 sides for Outer Link
      // Front (along X)
      dummyObj.position.set(0, y, oz);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.set(outerL, 1, 1);
      dummyObj.updateMatrix();
      hoopInstanced.setMatrixAt(hIndex++, dummyObj.matrix);

      // Back (along X)
      dummyObj.position.set(0, y, -oz);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.set(outerL, 1, 1);
      dummyObj.updateMatrix();
      hoopInstanced.setMatrixAt(hIndex++, dummyObj.matrix);

      // Right (along Z, rotate Y 90 deg)
      dummyObj.position.set(ox, y, 0);
      dummyObj.rotation.set(0, Math.PI / 2, 0);
      dummyObj.scale.set(outerW, 1, 1);
      dummyObj.updateMatrix();
      hoopInstanced.setMatrixAt(hIndex++, dummyObj.matrix);

      // Left (along Z, rotate Y 90 deg)
      dummyObj.position.set(-ox, y, 0);
      dummyObj.rotation.set(0, Math.PI / 2, 0);
      dummyObj.scale.set(outerW, 1, 1);
      dummyObj.updateMatrix();
      hoopInstanced.setMatrixAt(hIndex++, dummyObj.matrix);

      // Inner Link dimensions
      const innerL = (halfL_inner + coverM) * 2;
      const innerW = (halfW_inner + coverM) * 2;
      const ix = halfL_inner + coverM;
      const iz = halfW_inner + coverM;

      // 4 sides for Inner Link
      // Front
      dummyObj.position.set(0, y, iz);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.set(innerL, 1, 1);
      dummyObj.updateMatrix();
      hoopInstanced.setMatrixAt(hIndex++, dummyObj.matrix);

      // Back
      dummyObj.position.set(0, y, -iz);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.set(innerL, 1, 1);
      dummyObj.updateMatrix();
      hoopInstanced.setMatrixAt(hIndex++, dummyObj.matrix);

      // Right
      dummyObj.position.set(ix, y, 0);
      dummyObj.rotation.set(0, Math.PI / 2, 0);
      dummyObj.scale.set(innerW, 1, 1);
      dummyObj.updateMatrix();
      hoopInstanced.setMatrixAt(hIndex++, dummyObj.matrix);

      // Left
      dummyObj.position.set(-ix, y, 0);
      dummyObj.rotation.set(0, Math.PI / 2, 0);
      dummyObj.scale.set(innerW, 1, 1);
      dummyObj.updateMatrix();
      hoopInstanced.setMatrixAt(hIndex++, dummyObj.matrix);
    }

    hoopInstanced.instanceMatrix.needsUpdate = true;
    rebarGroup.add(hoopInstanced);

    // --- Instanced Mesh C: Base Slab Orthogonal Mesh ---
    const baseSlabProjection = 0.2;
    const baseL = tankL + 2 * tWallM + 2 * baseSlabProjection;
    const baseW = tankW + 2 * tWallM + 2 * baseSlabProjection;
    
    const rL = baseL / 2 - coverM;
    const rW = baseW / 2 - coverM;
    const bSpacingM = baseMeshSpacing / 1000;

    // Gather grid chord positions in X and Y
    const xCoordinates: number[] = [];
    for (let x = -rL; x <= rL; x += bSpacingM) {
      xCoordinates.push(x);
    }
    const zCoordinates: number[] = [];
    for (let z = -rW; z <= rW; z += bSpacingM) {
      zCoordinates.push(z);
    }

    // bottom X + bottom Y + top X + top Y layers
    const totalBaseMeshInstances = (xCoordinates.length * 2) + (zCoordinates.length * 2);
    
    const baseBarUnitGeom = new THREE.CylinderGeometry(baseBarRad, baseBarRad, 1, 6);
    baseBarUnitGeom.rotateZ(Math.PI / 2); // Horizontal X aligned

    const baseMeshInstanced = new THREE.InstancedMesh(baseBarUnitGeom, rebarMaterial, totalBaseMeshInstances);
    baseMeshInstanced.castShadow = true;
    let bIndex = 0;

    const baseHeight = params.baseThickness / 1000;
    const bTopY = -coverM;
    const bBottomY = -baseHeight + coverM;

    // Top Layer
    // X bars
    zCoordinates.forEach((zVal) => {
      dummyObj.position.set(0, bTopY, zVal);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.set(baseL - 2 * coverM, 1, 1);
      dummyObj.updateMatrix();
      baseMeshInstanced.setMatrixAt(bIndex++, dummyObj.matrix);
    });
    // Y bars
    xCoordinates.forEach((xVal) => {
      dummyObj.position.set(xVal, bTopY - baseBarRad * 2, 0);
      dummyObj.rotation.set(0, Math.PI / 2, 0);
      dummyObj.scale.set(baseW - 2 * coverM, 1, 1);
      dummyObj.updateMatrix();
      baseMeshInstanced.setMatrixAt(bIndex++, dummyObj.matrix);
    });

    // Bottom Layer
    // X bars
    zCoordinates.forEach((zVal) => {
      dummyObj.position.set(0, bBottomY, zVal);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.set(baseL - 2 * coverM, 1, 1);
      dummyObj.updateMatrix();
      baseMeshInstanced.setMatrixAt(bIndex++, dummyObj.matrix);
    });
    // Y bars
    xCoordinates.forEach((xVal) => {
      dummyObj.position.set(xVal, bBottomY + baseBarRad * 2, 0);
      dummyObj.rotation.set(0, Math.PI / 2, 0);
      dummyObj.scale.set(baseW - 2 * coverM, 1, 1);
      dummyObj.updateMatrix();
      baseMeshInstanced.setMatrixAt(bIndex++, dummyObj.matrix);
    });

    baseMeshInstanced.instanceMatrix.needsUpdate = true;
    rebarGroup.add(baseMeshInstanced);

    // --- Instanced Mesh D: Roof slab rebar skipping manhole cutout ---
    if (params.roofType === "flat") {
      const roofSpacingM = verticalBarSpacing / 1000;
      const roofL = tankL + 2 * tWallM;
      const roofW = tankW + 2 * tWallM;
      const halfRoofL = roofL / 2 - coverM;
      const halfRoofW = roofW / 2 - coverM;
      const halfManhole = mSizeM / 2;

      const halfL_outer = tankL / 2 + tWallM;
      const halfW_outer = tankW / 2 + tWallM;

      // Shift manhole towards the top-right corner to match geometry.ts
      const mX = halfL_outer - halfManhole - coverM - 0.15;
      const mZ = halfW_outer - halfManhole - coverM - 0.15;

      // Coordinate grids
      const rxCoords: number[] = [];
      for (let x = -halfRoofL; x <= halfRoofL; x += roofSpacingM) {
        rxCoords.push(x);
      }
      const rzCoords: number[] = [];
      for (let z = -halfRoofW; z <= halfRoofW; z += roofSpacingM) {
        rzCoords.push(z);
      }

      // Draw bars. If a bar crosses the manhole box [mX - halfManhole, mX + halfManhole], split it
      const roofInstances: { pos: THREE.Vector3; scale: number; rotY: number }[] = [];
      
      const roofThickness = params.roofThickness / 1000;
      const rTopY = height + roofThickness - coverM;

      // 1. Lengthwise Bars (X direction, along length)
      rzCoords.forEach((zVal) => {
        const isCrossingCutout = Math.abs(zVal - mZ) < halfManhole;
        if (isCrossingCutout) {
          // Segment left of manhole
          const leftLength = (mX - halfManhole) - (-halfRoofL);
          const leftPos = -halfRoofL + leftLength / 2;
          if (leftLength > 0.1) {
            roofInstances.push({ pos: new THREE.Vector3(leftPos, rTopY, zVal), scale: leftLength, rotY: 0 });
          }

          // Segment right of manhole
          const rightLength = halfRoofL - (mX + halfManhole);
          const rightPos = halfRoofL - rightLength / 2;
          if (rightLength > 0.1) {
            roofInstances.push({ pos: new THREE.Vector3(rightPos, rTopY, zVal), scale: rightLength, rotY: 0 });
          }
        } else {
          // Fully continuous bar
          roofInstances.push({ pos: new THREE.Vector3(0, rTopY, zVal), scale: roofL - 2 * coverM, rotY: 0 });
        }
      });

      // 2. Widthwise Bars (Z direction, along width)
      rxCoords.forEach((xVal) => {
        const isCrossingCutout = Math.abs(xVal - mX) < halfManhole;
        if (isCrossingCutout) {
          // Segment front of manhole
          const frontLength = (mZ - halfManhole) - (-halfRoofW);
          const frontPos = -halfRoofW + frontLength / 2;
          if (frontLength > 0.1) {
            roofInstances.push({ pos: new THREE.Vector3(xVal, rTopY - vBarRad * 2, frontPos), scale: frontLength, rotY: Math.PI / 2 });
          }

          // Segment back of manhole
          const backLength = halfRoofW - (mZ + halfManhole);
          const backPos = halfRoofW - backLength / 2;
          if (backLength > 0.1) {
            roofInstances.push({ pos: new THREE.Vector3(xVal, rTopY - vBarRad * 2, backPos), scale: backLength, rotY: Math.PI / 2 });
          }
        } else {
          // Fully continuous bar
          roofInstances.push({ pos: new THREE.Vector3(xVal, rTopY - vBarRad * 2, 0), scale: roofW - 2 * coverM, rotY: Math.PI / 2 });
        }
      });

      // Diagonal Trimming reinforcement bars at corners (4 corners, 2 bars per corner)
      const diagonalInstances: { pos: THREE.Vector3; scale: number; rotY: number }[] = [];
      const diagLen = 1.2;
      diagonalInstances.push({ pos: new THREE.Vector3(mX - halfManhole - 0.15, rTopY, mZ - halfManhole - 0.15), scale: diagLen, rotY: Math.PI / 4 });
      diagonalInstances.push({ pos: new THREE.Vector3(mX + halfManhole + 0.15, rTopY, mZ - halfManhole - 0.15), scale: diagLen, rotY: -Math.PI / 4 });
      diagonalInstances.push({ pos: new THREE.Vector3(mX - halfManhole - 0.15, rTopY, mZ + halfManhole + 0.15), scale: diagLen, rotY: -Math.PI / 4 });
      diagonalInstances.push({ pos: new THREE.Vector3(mX + halfManhole + 0.15, rTopY, mZ + halfManhole + 0.15), scale: diagLen, rotY: Math.PI / 4 });

      const roofBarUnitGeom = new THREE.CylinderGeometry(vBarRad, vBarRad, 1, 6);
      roofBarUnitGeom.rotateZ(Math.PI / 2); // align X

      const totalRoofInstances = roofInstances.length + diagonalInstances.length;
      const roofMeshInstanced = new THREE.InstancedMesh(roofBarUnitGeom, rebarMaterial, totalRoofInstances);
      roofMeshInstanced.castShadow = true;
      let rIndex = 0;

      // Instantiate roof grid
      roofInstances.forEach((inst) => {
        dummyObj.position.copy(inst.pos);
        dummyObj.rotation.set(0, inst.rotY, 0);
        dummyObj.scale.set(inst.scale, 1, 1);
        dummyObj.updateMatrix();
        roofMeshInstanced.setMatrixAt(rIndex++, dummyObj.matrix);
      });

      // Instantiate diagonal trimming bars
      diagonalInstances.forEach((inst) => {
        dummyObj.position.copy(inst.pos);
        dummyObj.rotation.set(0, inst.rotY, 0);
        dummyObj.scale.set(inst.scale, 1, 1);
        dummyObj.updateMatrix();
        roofMeshInstanced.setMatrixAt(rIndex++, dummyObj.matrix);
      });

      roofMeshInstanced.instanceMatrix.needsUpdate = true;
      rebarGroup.add(roofMeshInstanced);
    }

    // Adjust camera & controls target dynamically to keep model centered
    if (controlsRef.current) {
      const camera = controlsRef.current.object as THREE.PerspectiveCamera;
      const maxDim = Math.max(tankL, tankW);

      if (isInitialRef.current) {
        // Proportional horizontal viewing angle for perfect framing
        camera.position.set(maxDim * 1.4, height * 0.7, maxDim * 1.4);
        isInitialRef.current = false;
      }

      controlsRef.current.target.set(0, height / 2, 0);
      controlsRef.current.update();
    }

  }, [params, viewMode]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-[480px] rounded-lg overflow-hidden border border-slate-800 bg-slate-900 relative shadow-inner"
    />
  );
};
