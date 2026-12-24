import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface CompanySettings {
  id?: string;
  is_primary?: boolean;

  // Identity & Branding
  company_name: string;
  trade_name: string;
  tagline: string;
  logo_url: string;
  signature_url: string;

  // Tax & Statutory Compliance
  gstin: string;
  pan: string;
  state_name: string;
  state_code: string;

  // Registered / Corporate Office Address
  reg_address_line1: string;
  reg_address_line2: string;
  reg_city: string;
  reg_state: string;
  reg_pincode: string;

  // Factory / Casting Yard Address
  factory_address_line1: string;
  factory_address_line2: string;
  factory_city: string;
  factory_state: string;
  factory_pincode: string;

  // Contact Details
  phone: string;
  secondary_phone: string;
  email: string;
  website: string;

  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export const EMPTY_COMPANY_SETTINGS: CompanySettings = {
  company_name: "",
  trade_name: "",
  tagline: "",
  logo_url: "",
  signature_url: "",
  gstin: "",
  pan: "",
  state_name: "",
  state_code: "",
  reg_address_line1: "",
  reg_address_line2: "",
  reg_city: "",
  reg_state: "",
  reg_pincode: "",
  factory_address_line1: "",
  factory_address_line2: "",
  factory_city: "",
  factory_state: "",
  factory_pincode: "",
  phone: "",
  secondary_phone: "",
  email: "",
  website: "",
};

// Strictly in-memory snapshot populated only from public.company_settings (no localStorage, no hardcoded defaults)
let currentSettings: CompanySettings | null = null;
let currentLogoDataUrl: string | null = null;
let currentLogoSourceUrl: string | null = null;
let currentSignatureDataUrl: string | null = null;
let currentSignatureSourceUrl: string | null = null;

function normalizeRow(row: Record<string, any>): CompanySettings {
  const out: CompanySettings = { ...EMPTY_COMPANY_SETTINGS };
  if (row.id) out.id = String(row.id);
  if (typeof row.is_primary === "boolean") out.is_primary = row.is_primary;
  for (const key of Object.keys(EMPTY_COMPANY_SETTINGS) as (keyof CompanySettings)[]) {
    if (key in row && row[key] !== null && row[key] !== undefined) {
      (out as any)[key] = String(row[key]);
    }
  }
  if (row.updated_by) out.updated_by = String(row.updated_by);
  if (row.created_at) out.created_at = String(row.created_at);
  if (row.updated_at) out.updated_at = String(row.updated_at);
  return out;
}

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function syncAssetDataUrls(settings: CompanySettings | null): Promise<void> {
  if (!settings?.logo_url) {
    currentLogoDataUrl = null;
    currentLogoSourceUrl = null;
  } else if (settings.logo_url !== currentLogoSourceUrl) {
    currentLogoSourceUrl = settings.logo_url;
    currentLogoDataUrl = await loadImageAsDataUrl(settings.logo_url);
  }

  if (!settings?.signature_url) {
    currentSignatureDataUrl = null;
    currentSignatureSourceUrl = null;
  } else if (settings.signature_url !== currentSignatureSourceUrl) {
    currentSignatureSourceUrl = settings.signature_url;
    currentSignatureDataUrl = await loadImageAsDataUrl(settings.signature_url);
  }
}

export function getCompanySettings(): CompanySettings | null {
  return currentSettings;
}

export function getCompanyLogoDataUrl(): string | null {
  return currentLogoDataUrl;
}

export function getCompanySignatureDataUrl(): string | null {
  return currentSignatureDataUrl;
}

export function getCompanyDisplayName(): string {
  return currentSettings?.company_name?.trim() || "";
}

export function getCompanyLogoUrl(): string {
  return currentSettings?.logo_url?.trim() || "";
}

export function getFormattedRegisteredAddress(s: CompanySettings | null = currentSettings): string {
  if (!s) return "";
  const lines = [
    s.reg_address_line1,
    s.reg_address_line2,
    [s.reg_city, s.reg_pincode].filter(Boolean).join(" - "),
    s.reg_state,
  ]
    .map((x) => (x || "").trim())
    .filter(Boolean);
  return lines.join(", ");
}

export function getFormattedFactoryAddress(s: CompanySettings | null = currentSettings): string {
  if (!s) return "";
  const lines = [
    s.factory_address_line1,
    s.factory_address_line2,
    [s.factory_city, s.factory_pincode].filter(Boolean).join(" - "),
    s.factory_state,
  ]
    .map((x) => (x || "").trim())
    .filter(Boolean);
  return lines.join(", ");
}

export async function fetchCompanySettings(): Promise<CompanySettings | null> {
  const { data, error } = await (supabase as any)
    .from("company_settings")
    .select("*")
    .eq("is_primary", true)
    .maybeSingle();

  if (error) {
    throw error;
  }

  currentSettings = data ? normalizeRow(data) : null;
  await syncAssetDataUrls(currentSettings);
  return currentSettings;
}

export async function saveCompanySettings(
  payload: CompanySettings,
): Promise<CompanySettings> {
  const cleanName = payload.company_name.trim();
  if (!cleanName) {
    throw new Error("Company legal name is required.");
  }

  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id || null;

  const dbPayload: Record<string, any> = {
    is_primary: true,
    company_name: cleanName,
    trade_name: payload.trade_name.trim() || null,
    tagline: payload.tagline.trim() || null,
    logo_url: payload.logo_url.trim() || null,
    signature_url: payload.signature_url.trim() || null,
    gstin: payload.gstin.trim().toUpperCase() || null,
    pan: payload.pan.trim().toUpperCase() || null,
    state_name: payload.state_name.trim() || null,
    state_code: payload.state_code.trim() || null,
    reg_address_line1: payload.reg_address_line1.trim() || null,
    reg_address_line2: payload.reg_address_line2.trim() || null,
    reg_city: payload.reg_city.trim() || null,
    reg_state: payload.reg_state.trim() || null,
    reg_pincode: payload.reg_pincode.trim() || null,
    factory_address_line1: payload.factory_address_line1.trim() || null,
    factory_address_line2: payload.factory_address_line2.trim() || null,
    factory_city: payload.factory_city.trim() || null,
    factory_state: payload.factory_state.trim() || null,
    factory_pincode: payload.factory_pincode.trim() || null,
    phone: payload.phone.trim() || null,
    secondary_phone: payload.secondary_phone.trim() || null,
    email: payload.email.trim() || null,
    website: payload.website.trim() || null,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };

  let res: { data: any; error: any };
  let targetId = payload.id;

  if (!targetId) {
    const { data: existing, error: lookupError } = await (supabase as any)
      .from("company_settings")
      .select("id")
      .eq("is_primary", true)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing?.id) targetId = String(existing.id);
  }

  if (targetId) {
    res = await (supabase as any)
      .from("company_settings")
      .update(dbPayload)
      .eq("id", targetId)
      .select("*")
      .single();
  } else {
    res = await (supabase as any)
      .from("company_settings")
      .insert(dbPayload)
      .select("*")
      .single();
  }

  if (res.error) throw res.error;

  const saved = normalizeRow(res.data);
  currentSettings = saved;
  await syncAssetDataUrls(saved);
  return saved;
}

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/svg+xml",
]);
const MAX_ASSET_BYTES = 2 * 1024 * 1024;

export async function uploadCompanyAsset(
  file: File,
  kind: "logo" | "signature",
): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error("Please upload a PNG, JPG, WEBP, or SVG image.");
  }
  if (file.size > MAX_ASSET_BYTES) {
    throw new Error("Image size must be 2 MB or less.");
  }

  const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${kind}/${kind}-${Date.now()}.${ext || "png"}`;

  const { error: uploadError } = await supabase.storage
    .from("company-assets")
    .upload(path, file, {
      cacheControl: "3600",
      upsert: true,
      contentType: file.type,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data } = supabase.storage.from("company-assets").getPublicUrl(path);
  if (!data?.publicUrl) {
    throw new Error("Could not resolve public URL for uploaded asset.");
  }
  return data.publicUrl;
}

export function useCompanySettings(enabled = true) {
  return useQuery({
    queryKey: ["company_settings"],
    queryFn: fetchCompanySettings,
    enabled,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}
