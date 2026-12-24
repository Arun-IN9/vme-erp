import { toast } from "sonner";

/**
 * Audio feedback helper for Face Attendance punch confirmation.
 * Plays pleasant confirmation chime and speaks "Thank you!" upon successful punch.
 * Error messages have NO audio.
 */

// Centralized Alert Timestamps Map to prevent rapid toast flickering
const alertTimestamps = new Map<string, number>();

export function isAlertInCooldown(key: string, cooldownMs = 3000): boolean {
  const now = Date.now();
  const lastTime = alertTimestamps.get(key) || 0;
  return now - lastTime < cooldownMs;
}

export function getAlertRemainingCooldownSec(key: string, cooldownMs = 3000): number {
  const now = Date.now();
  const lastTime = alertTimestamps.get(key) || 0;
  const remainingMs = cooldownMs - (now - lastTime);
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

export function setAlertCooldown(key: string): void {
  alertTimestamps.set(key, Date.now());
}

/**
 * Trigger error/warning/info toast notifications without audio or cooling delay.
 * Deduplicates toasts by key to prevent stacked duplicate banners.
 */
export function triggerCooldownAlert(
  key: string,
  options: {
    toastMessage: string;
    toastType?: "error" | "warning" | "info";
    cooldownMs?: number;
    audioFn?: () => boolean | void;
  }
): boolean {
  const cooldownMs = options.cooldownMs ?? 2500;
  const now = Date.now();
  const lastTime = alertTimestamps.get(key) || 0;

  if (now - lastTime < cooldownMs) {
    return false;
  }

  // Record timestamp
  alertTimestamps.set(key, now);

  // Trigger deduplicated toast with fixed ID to prevent stacking
  const toastType = options.toastType || "error";
  if (toastType === "error") {
    toast.error(options.toastMessage, { id: `alert-${key}`, duration: 4000 });
  } else if (toastType === "warning") {
    toast.warning(options.toastMessage, { id: `alert-${key}`, duration: 4000 });
  } else {
    toast.info(options.toastMessage, { id: `alert-${key}`, duration: 4000 });
  }

  return true;
}

export function isOutOfLocationPlaying(): boolean {
  return false;
}

export function resetAudioAlertCooldowns(): void {
  alertTimestamps.clear();
}

/**
 * Play pleasant positive confirmation chime & speech "Thank you!" when attendance punch is successfully recorded.
 */
export function playThankYouAudio(): void {
  if (typeof window === "undefined") return;

  // 1. Play pleasant two-tone confirmation chime using Web Audio API
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioContextClass) {
      const ctx = new AudioContextClass();

      // Tone 1 (High note D5)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(587.33, ctx.currentTime);
      gain1.gain.setValueAtTime(0.15, ctx.currentTime);
      gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(ctx.currentTime);
      osc1.stop(ctx.currentTime + 0.35);

      // Tone 2 (Higher harmony note A5)
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.08);
      gain2.gain.setValueAtTime(0.18, ctx.currentTime + 0.08);
      gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(ctx.currentTime + 0.08);
      osc2.stop(ctx.currentTime + 0.45);
    }
  } catch (audioErr) {
    // Audio context might be restricted before first gesture; ignore
  }

  // 2. Speak "Thank you!" using Web Speech Synthesis API
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance("Thank you!");
      utterance.rate = 1.05;
      utterance.pitch = 1.1;
      utterance.volume = 1.0;
      utterance.lang = "en-US";

      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        const preferredVoice =
          voices.find(
            (v) =>
              v.lang.startsWith("en") &&
              (v.name.includes("Natural") ||
                v.name.includes("Google") ||
                v.name.includes("Samantha") ||
                v.name.includes("Zira"))
          ) || voices.find((v) => v.lang.startsWith("en"));
        if (preferredVoice) {
          utterance.voice = preferredVoice;
        }
      }

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn("Speech synthesis playback error:", err);
    }
  }
}

// Error audio functions remain completely silent / no-ops as requested
export function playOutOfLocationAudio(_onEnded?: () => void): boolean { return false; }
export function playLocationNotSelectedAudio(_onEnded?: () => void): boolean { return false; }
export function playNoCoordinatesAudio(_onEnded?: () => void): boolean { return false; }
export function playAlreadyRegisteredAudio(_employeeName: string, _onEnded?: () => void): boolean { return false; }
