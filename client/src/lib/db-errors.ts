import { toast } from "sonner";

/**
 * supabase-js RETURNS errors, it does not throw them, so `try { await supabase... } catch {}`
 * hides every failure. Use these two helpers so a failed save or load is always shown.
 */

/** Throws when a save failed. `what` completes the sentence "Could not save ...". */
export function throwIfSaveFailed(result: { error?: any } | null | undefined, what: string): void {
  const error = result?.error;
  if (error) {
    console.error(`Could not save ${what}:`, error);
    throw new Error(`Could not save ${what}: ${error.message || "database error"}`);
  }
}

/** Shows a failed load once (repeats replace the same message). `what` completes "Could not load ...". */
export function reportLoadError(what: string, error: any): void {
  console.error(`Could not load ${what}:`, error);
  toast.error(`Could not load ${what}: ${error?.message || "database error"}`, { id: `load-${what}` });
}
