const fs = require('fs');
const path = require('path');

const target = path.join(__dirname, '../src/components/model-view.tsx');
let code = fs.readFileSync(target, 'utf8');

// 1. Update Faces parameters to include selectedBoxes and shiftKey
const oldFacesParams = `function Faces({
  polys,
  opacity = 0.5,
  outline = false,
  hoveredBox = null,
  selectedBox = null,
  onHoverBox,
  onSelectBox,
}: {
  polys: Poly[];
  opacity?: number;
  outline?: boolean;
  hoveredBox?: Box | null;
  selectedBox?: Box | null;
  onHoverBox?: (b: Box | null) => void;
  onSelectBox?: (b: Box | null) => void;
})`;

const newFacesParams = `function Faces({
  polys,
  opacity = 0.5,
  outline = false,
  hoveredBox = null,
  selectedBox = null,
  selectedBoxes = [],
  onHoverBox,
  onSelectBox,
}: {
  polys: Poly[];
  opacity?: number;
  outline?: boolean;
  hoveredBox?: Box | null;
  selectedBox?: Box | null;
  selectedBoxes?: Box[];
  onHoverBox?: (b: Box | null) => void;
  onSelectBox?: (b: Box | null, shiftKey?: boolean) => void;
})`;

code = code.replace(oldFacesParams, newFacesParams);

// 2. Update isSelected inside Faces
const oldIsSelected = `        const isSelected =
          selectedBox &&
          (p.box === selectedBox ||
            (p.box.group === selectedBox.group &&
              selectedBox.item !== undefined &&
              p.box.item === selectedBox.item));`;

const newIsSelected = `        const isSingleSelected =
          selectedBox &&
          (p.box === selectedBox ||
            (p.box.group === selectedBox.group &&
              selectedBox.item !== undefined &&
              p.box.item === selectedBox.item));

        const isMultiSelected =
          selectedBoxes &&
          selectedBoxes.some(
            b =>
              b === p.box ||
              (b.group === p.box.group && b.item !== undefined && b.item === p.box.item)
          );

        const isSelected = isSingleSelected || isMultiSelected;`;

code = code.replace(oldIsSelected, newIsSelected);

// 3. Update pointer handlers on polygon inside Faces
const oldPolyPointers = `            onPointerDown={e => {
              e.stopPropagation();
              onSelectBox?.(p.box);
            }}
            onClick={e => {
              e.stopPropagation();
              onSelectBox?.(p.box);
            }}`;

const newPolyPointers = `            onPointerDown={e => {
              e.stopPropagation();
              onSelectBox?.(p.box, e.shiftKey);
            }}
            onClick={e => {
              e.stopPropagation();
              onSelectBox?.(p.box, e.shiftKey);
            }}`;

code = code.replace(oldPolyPointers, newPolyPointers);

// 4. Update Visualizer state hooks
const oldStateHooks = `  // Touch & Piece Selection State
  const [hoveredBox, setHoveredBox] = useState<Box | null>(null);
  const [selectedBox, setSelectedBox] = useState<Box | null>(null);
  const [editorOpen, setEditorOpen] = useState<boolean>(false);
  const pointerDownRef = useRef<{ x: number; y: number; time: number } | null>(null);`;

const newStateHooks = `  // Touch & Piece Selection State
  const [hoveredBox, setHoveredBox] = useState<Box | null>(null);
  const [selectedBox, setSelectedBox] = useState<Box | null>(null);
  const [selectedBoxes, setSelectedBoxes] = useState<Box[]>([]);
  const [isMultiSelectMode, setIsMultiSelectMode] = useState<boolean>(false);
  const [editorOpen, setEditorOpen] = useState<boolean>(false);
  const pointerDownRef = useRef<{ x: number; y: number; time: number } | null>(null);

  // Toggle or add item to multi-selection
  const handleBoxSelect = (box: Box | null, shiftKey = false) => {
    if (!box) {
      if (!isMultiSelectMode && !shiftKey) {
        setSelectedBox(null);
        setSelectedBoxes([]);
      }
      return;
    }

    if (isMultiSelectMode || shiftKey) {
      setSelectedBoxes(prev => {
        const exists = prev.some(
          b => b === box || (b.group === box.group && b.item !== undefined && b.item === box.item)
        );
        if (exists) {
          const next = prev.filter(
            b => !(b === box || (b.group === box.group && b.item !== undefined && b.item === box.item))
          );
          if (next.length === 0) setSelectedBox(null);
          else setSelectedBox(next[next.length - 1]!);
          return next;
        } else {
          setSelectedBox(box);
          return [...prev, box];
        }
      });
    } else {
      setSelectedBox(box);
      setSelectedBoxes([box]);
      if (inputs && onChange) {
        setEditorOpen(true);
      }
    }
  };`;

code = code.replace(oldStateHooks, newStateHooks);

// 5. Update onMove to allow free rotation -89.5 to +89.5
const oldOnMove = `    if (drag.current.shift) {
      setPan(p => ({ x: p.x - dx * scale, y: p.y - dy * scale }));
    } else {
      setCam(c => ({
        az: (c.az - dx * 0.4 + 360) % 360,
        el: Math.min(89, Math.max(1, c.el + dy * 0.4)),
      }));
    }`;

const newOnMove = `    if (drag.current.shift) {
      setPan(p => ({ x: p.x - dx * scale, y: p.y - dy * scale }));
    } else {
      setCam(c => ({
        az: (c.az - dx * 0.4 + 360) % 360,
        el: Math.min(89.5, Math.max(-89.5, c.el + dy * 0.4)),
      }));
    }`;

code = code.replace(oldOnMove, newOnMove);

// 6. Update SVG onWheel and onPointerDown for natural CAD interaction
const oldSvgEvents = `          onPointerDown={e => {
            pointerDownRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
            if (measuring) {
              const svg = e.currentTarget,
                pt = svg.createSVGPoint();
              pt.x = e.clientX;
              pt.y = e.clientY;
              const m = svg.getScreenCTM();
              if (!m) return;
              const q = pt.matrixTransform(m.inverse());
              const best = corners
                .map(c => {
                  const [sx, sy] = toScreen(c, cam);
                  return { c, d: Math.hypot(sx - q.x, sy - q.y) };
                })
                .sort((a, b) => a.d - b.d)[0];
              if (best && best.d < vw * 0.03)
                setPicks(p => (p.length >= 2 ? [best.c] : [...p, best.c]));
              return;
            }
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, shift: e.shiftKey };
          }}
          onPointerMove={onMove}
          onPointerUp={() => {
            drag.current = null;
            pointerDownRef.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
            pointerDownRef.current = null;
          }}
          onWheel={e => {
            if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
              const dx = e.deltaX || e.deltaY;
              setPan(p => ({ ...p, x: p.x + dx * (vw / 600) }));
            } else if (e.ctrlKey || e.metaKey) {
              const factor = e.deltaY < 0 ? 1.15 : 0.85;
              setZoom(z => Math.max(0.2, Math.min(8, z * factor)));
            }
          }}`;

const newSvgEvents = `          onContextMenu={e => e.preventDefault()}
          onPointerDown={e => {
            pointerDownRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
            if (measuring) {
              const svg = e.currentTarget,
                pt = svg.createSVGPoint();
              pt.x = e.clientX;
              pt.y = e.clientY;
              const m = svg.getScreenCTM();
              if (!m) return;
              const q = pt.matrixTransform(m.inverse());
              const best = corners
                .map(c => {
                  const [sx, sy] = toScreen(c, cam);
                  return { c, d: Math.hypot(sx - q.x, sy - q.y) };
                })
                .sort((a, b) => a.d - b.d)[0];
              if (best && best.d < vw * 0.03)
                setPicks(p => (p.length >= 2 ? [best.c] : [...p, best.c]));
              return;
            }
            e.currentTarget.setPointerCapture(e.pointerId);
            const isPan = e.button === 1 || e.button === 2 || e.shiftKey;
            drag.current = { x: e.clientX, y: e.clientY, shift: isPan };
          }}
          onPointerMove={onMove}
          onPointerUp={() => {
            drag.current = null;
            pointerDownRef.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
            pointerDownRef.current = null;
          }}
          onWheel={e => {
            const factor = e.deltaY < 0 ? 1.12 : 0.89;
            setZoom(z => Math.max(0.08, Math.min(25, z * factor)));
          }}`;

code = code.replace(oldSvgEvents, newSvgEvents);

// 7. Update Faces invocation inside SVG
const oldFacesCall = `          <Faces
            polys={polys}
            opacity={activeOpacity}
            hoveredBox={hoveredBox}
            selectedBox={selectedBox}
            onHoverBox={setHoveredBox}
            onSelectBox={box => {
              setSelectedBox(box);
              if (box && inputs && onChange) {
                setEditorOpen(true);
              }
            }}
          />`;

const newFacesCall = `          <Faces
            polys={polys}
            opacity={activeOpacity}
            hoveredBox={hoveredBox}
            selectedBox={selectedBox}
            selectedBoxes={selectedBoxes}
            onHoverBox={setHoveredBox}
            onSelectBox={(box, shiftKey) => handleBoxSelect(box, shiftKey)}
          />`;

code = code.replace(oldFacesCall, newFacesCall);

fs.writeFileSync(target, code, 'utf8');
console.log('Step 1 of model-view update applied successfully!');
