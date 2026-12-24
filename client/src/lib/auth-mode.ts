/**
 * Which login the app uses. Off by default: without VITE_AUTH_MODE=express everything
 * works with Supabase as before. "express" is for development computers only until cutover
 * (docs/phase-2-plan.md). Set at build time, so the unused login code is left out of the bundle.
 */
export const EXPRESS_AUTH = import.meta.env.VITE_AUTH_MODE === "express";
