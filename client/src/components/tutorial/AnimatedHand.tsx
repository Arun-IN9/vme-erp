import React from "react";
import { motion, AnimatePresence } from "framer-motion";

export interface HandTarget {
  x: number;
  y: number;
  width: number;
  height: number;
  actionText?: string;
}

export function AnimatedHandPointer({ target }: { target: HandTarget | null }) {
  if (!target) return null;

  // Aim fingertip at the center or convenient click point of the target element
  const targetX = target.x + Math.min(target.width / 2, 40);
  const targetY = target.y + Math.min(target.height / 2, 24);

  return (
    <div className="fixed inset-0 pointer-events-none z-[10000001] overflow-hidden">
      <AnimatePresence>
        <motion.div
          key="animated-hand"
          initial={{ opacity: 0, scale: 0.7, x: targetX + 40, y: targetY + 60 }}
          animate={{
            opacity: 1,
            scale: 1,
            x: targetX,
            y: targetY,
          }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={{
            type: "spring",
            stiffness: 280,
            damping: 24,
            mass: 0.8,
          }}
          className="absolute origin-top-left"
          style={{ left: 0, top: 0 }}
        >
          {/* Tapping & Pressing Animation Container */}
          <motion.div
            animate={{
              scale: [1, 0.88, 1, 1],
              rotate: [-15, -10, -18, -15],
              y: [0, -6, 2, 0],
            }}
            transition={{
              duration: 1.6,
              repeat: Infinity,
              ease: "easeInOut",
              times: [0, 0.4, 0.7, 1],
            }}
            className="relative"
          >
            {/* Ripple Wave Pulse Effect from fingertip */}
            <motion.div
              animate={{
                scale: [0.6, 2.4],
                opacity: [0.9, 0],
              }}
              transition={{
                duration: 1.6,
                repeat: Infinity,
                ease: "easeOut",
                times: [0.3, 1],
              }}
              className="absolute -top-3 -left-3 w-8 h-8 rounded-full border-2 border-primary bg-primary/20 pointer-events-none"
            />
            <motion.div
              animate={{
                scale: [0.4, 1.8],
                opacity: [0.7, 0],
              }}
              transition={{
                duration: 1.6,
                repeat: Infinity,
                ease: "easeOut",
                delay: 0.2,
                times: [0.3, 1],
              }}
              className="absolute -top-2 -left-2 w-6 h-6 rounded-full border border-sky-400 bg-sky-400/20 pointer-events-none"
            />

            {/* Fingertip Tap Flash */}
            <motion.div
              animate={{
                opacity: [0, 1, 0],
                scale: [0.5, 1.2, 0.5],
              }}
              transition={{
                duration: 1.6,
                repeat: Infinity,
                times: [0.35, 0.45, 0.6],
              }}
              className="absolute -top-1 -left-1 w-3 h-3 rounded-full bg-primary shadow-[0_0_12px_rgba(59,130,246,0.9)] pointer-events-none"
            />

            {/* Modern Vector Pointing Hand */}
            <svg
              width="68"
              height="68"
              viewBox="0 0 100 100"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="drop-shadow-[0_12px_24px_rgba(0,0,0,0.45)] filter"
              style={{
                transform: "translate(-12px, -6px)",
              }}
            >
              <defs>
                <linearGradient id="handSkinGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FBD38D" />
                  <stop offset="50%" stopColor="#F6AD55" />
                  <stop offset="100%" stopColor="#ED8936" />
                </linearGradient>
                <linearGradient id="cuffGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#3B82F6" />
                  <stop offset="100%" stopColor="#1D4ED8" />
                </linearGradient>
                <filter id="handShadow" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="2" dy="4" stdDeviation="3" floodOpacity="0.35" />
                </filter>
              </defs>

              {/* Glove/Sleeve Cuff */}
              <path
                d="M58 84 C56 76, 70 66, 80 74 C90 82, 82 94, 70 94 C62 94, 59 90, 58 84 Z"
                fill="url(#cuffGrad)"
                stroke="#1E3A8A"
                strokeWidth="2.5"
              />
              <rect
                x="62"
                y="78"
                width="22"
                height="6"
                rx="3"
                fill="#93C5FD"
                opacity="0.8"
                transform="rotate(35 62 78)"
              />

              {/* Main Hand Palm & Curved Fingers */}
              {/* Little finger */}
              <path
                d="M48 64 C42 66, 44 76, 52 74 C58 72, 60 64, 54 62"
                fill="url(#handSkinGrad)"
                stroke="#C05621"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              {/* Ring finger */}
              <path
                d="M40 56 C34 58, 36 68, 44 66 C50 64, 52 56, 46 54"
                fill="url(#handSkinGrad)"
                stroke="#C05621"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              {/* Middle finger */}
              <path
                d="M32 48 C26 50, 28 60, 36 58 C42 56, 44 48, 38 46"
                fill="url(#handSkinGrad)"
                stroke="#C05621"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              {/* Thumb */}
              <path
                d="M36 34 C30 36, 26 44, 32 50 C38 54, 46 48, 44 40 C42 34, 38 32, 36 34"
                fill="url(#handSkinGrad)"
                stroke="#C05621"
                strokeWidth="2.5"
                strokeLinecap="round"
              />

              {/* Hand Palm Base */}
              <path
                d="M34 42 C40 38, 55 42, 64 54 C72 65, 68 76, 60 78 C52 80, 42 74, 38 66 Z"
                fill="url(#handSkinGrad)"
                stroke="#C05621"
                strokeWidth="2.5"
              />

              {/* Extended Pointing Index Finger pointing towards (12, 12) */}
              <path
                d="M14 14 C10 18, 12 24, 18 28 L38 44 C42 47, 48 44, 46 38 L26 20 C22 16, 17 11, 14 14 Z"
                fill="url(#handSkinGrad)"
                stroke="#C05621"
                strokeWidth="2.8"
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              {/* Fingernail Highlight */}
              <path
                d="M15 15 C14 17, 16 20, 19 19 C20 18, 19 15, 17 14 Z"
                fill="#FFF5EB"
                opacity="0.85"
              />

              {/* Palm creases for depth */}
              <path
                d="M34 46 C38 52, 44 54, 50 56"
                stroke="#DD6B20"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.7"
              />
              <path
                d="M42 58 C46 62, 52 64, 58 66"
                stroke="#DD6B20"
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.6"
              />
            </svg>

            {/* Optional Floating Action Hint Badge */}
            {target.actionText && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className="absolute top-14 left-10 whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-semibold bg-primary text-primary-foreground shadow-lg shadow-primary/30 flex items-center gap-1.5 border border-primary-foreground/20 backdrop-blur-md"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                {target.actionText}
              </motion.div>
            )}
          </motion.div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
