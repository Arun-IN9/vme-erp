import React from "react";
import { FaceBoundingBox } from "@/lib/face-recognition";

interface SquareEdgeFaceTrackerProps {
  boxes?: FaceBoundingBox[];
  isAligned?: boolean;
  isMultiple?: boolean;
  isCameraOn?: boolean;
  employeeName?: string;
  isCapturing?: boolean;
  mirrored?: boolean;
  statusMessage?: string;
}

/**
 * Square-Edge Face Tracking Overlay with Autofocus Viewfinder Corners (┌ ┐ └ ┘)
 * Dynamically tracks detected faces in real-time and adapts border colors:
 * - Amber/White: Searching / Centering
 * - Emerald Green: Single Face Ready & Aligned
 * - Red / Rose: Multiple Faces Detected / Out of range / Face Covered
 */
export function SquareEdgeFaceTracker({
  boxes = [],
  isAligned = false,
  isMultiple = false,
  isCameraOn = true,
  employeeName,
  isCapturing = false,
  mirrored = true,
  statusMessage,
}: SquareEdgeFaceTrackerProps) {
  if (!isCameraOn) return null;

  // 1. Remove initial square edge when no face is present (clean view)
  if (!boxes || boxes.length === 0) {
    return null;
  }

  // 2. Dynamic Real-time Responsive Tracking Box around each detected face
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-10 select-none">
      {boxes.map((box, idx) => {
        // Standard or mirrored horizontal positioning (mirrored = true matches mobile selfie reflection)
        const boxLeft = mirrored
          ? Math.max(0, Math.min(95, 100 - box.leftPercent - box.widthPercent))
          : Math.max(0, Math.min(95, box.leftPercent));
        const top = Math.max(0, Math.min(95, box.topPercent));
        const width = Math.max(10, Math.min(92, box.widthPercent));
        const height = Math.max(10, Math.min(92, box.heightPercent));

        const isDuplicateOrEnrolled = statusMessage && (
          statusMessage.toLowerCase().includes("enrolled") ||
          statusMessage.toLowerCase().includes("duplicate") ||
          statusMessage.toLowerCase().includes("already")
        );

        const isCoveredOrError = isDuplicateOrEnrolled || (!isAligned && statusMessage && (
          statusMessage.toLowerCase().includes("cover") ||
          statusMessage.toLowerCase().includes("edge") ||
          statusMessage.toLowerCase().includes("close") ||
          statusMessage.toLowerCase().includes("far") ||
          statusMessage.toLowerCase().includes("eye") ||
          statusMessage.toLowerCase().includes("nose")
        ));

        const hasMultiple = isMultiple || (boxes && boxes.length > 1);

        const cornerColor = hasMultiple || isCoveredOrError
          ? "border-rose-500"
          : isAligned
          ? isCapturing
            ? "border-emerald-300 animate-ping"
            : "border-emerald-400"
          : "border-amber-400";

        const badgeBg = hasMultiple || isCoveredOrError
          ? "bg-rose-950/90 text-rose-200 border-rose-500/80 shadow-[0_0_10px_rgba(244,63,94,0.4)]"
          : isAligned
          ? "bg-emerald-950/90 text-emerald-200 border-emerald-500/80 shadow-[0_0_10px_rgba(16,185,129,0.4)]"
          : "bg-amber-950/90 text-amber-200 border-amber-500/80 shadow-[0_0_10px_rgba(245,158,11,0.3)]";

        const labelText = hasMultiple
          ? `Face #${idx + 1} ⚠️`
          : isDuplicateOrEnrolled
          ? statusMessage && statusMessage.length > 30
            ? `${statusMessage.slice(0, 28)}...`
            : statusMessage || "⚠️ Already Enrolled"
          : isAligned
          ? employeeName
            ? `✓ ${employeeName}`
            : "✓ Face Ready"
          : statusMessage
          ? statusMessage.length > 28
            ? `${statusMessage.slice(0, 26)}...`
            : statusMessage
          : "Aligning Face...";

        return (
          <div
            key={idx}
            style={{
              left: `${boxLeft}%`,
              top: `${top}%`,
              width: `${width}%`,
              height: `${height}%`,
            }}
            className={`absolute transition-all duration-100 ease-out flex flex-col justify-between p-0.5`}
          >
            {/* Top Corners */}
            <div className="flex justify-between w-full">
              <div
                className={`w-3.5 h-3.5 xs:w-4.5 xs:h-4.5 sm:w-6 sm:h-6 border-t-[2.5px] border-l-[2.5px] xs:border-t-[3px] xs:border-l-[3px] sm:border-t-[3.5px] sm:border-l-[3.5px] ${cornerColor} rounded-tl-sm drop-shadow-[0_0_6px_currentColor]`}
              />
              <div
                className={`w-3.5 h-3.5 xs:w-4.5 xs:h-4.5 sm:w-6 sm:h-6 border-t-[2.5px] border-r-[2.5px] xs:border-t-[3px] xs:border-r-[3px] sm:border-t-[3.5px] sm:border-r-[3.5px] ${cornerColor} rounded-tr-sm drop-shadow-[0_0_6px_currentColor]`}
              />
            </div>

            {/* Status Label centered inside the box */}
            <div className="flex justify-center px-0.5">
              <span
                className={`text-[9px] xs:text-[10px] sm:text-xs font-bold font-mono px-1.5 xs:px-2 py-0.5 rounded-full backdrop-blur-md border truncate max-w-full text-center transition-all ${badgeBg}`}
              >
                {labelText}
              </span>
            </div>

            {/* Bottom Corners */}
            <div className="flex justify-between w-full">
              <div
                className={`w-3.5 h-3.5 xs:w-4.5 xs:h-4.5 sm:w-6 sm:h-6 border-b-[2.5px] border-l-[2.5px] xs:border-b-[3px] xs:border-l-[3px] sm:border-b-[3.5px] sm:border-l-[3.5px] ${cornerColor} rounded-bl-sm drop-shadow-[0_0_6px_currentColor]`}
              />
              <div
                className={`w-3.5 h-3.5 xs:w-4.5 xs:h-4.5 sm:w-6 sm:h-6 border-b-[2.5px] border-r-[2.5px] xs:border-b-[3px] xs:border-r-[3px] sm:border-b-[3.5px] sm:border-r-[3.5px] ${cornerColor} rounded-br-sm drop-shadow-[0_0_6px_currentColor]`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
