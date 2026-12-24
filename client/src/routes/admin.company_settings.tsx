import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Building2,
  Upload,
  Trash2,
  Save,
  Loader2,
  ShieldCheck,
  MapPin,
  Copy,
  Phone,
  Lock,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRoleState } from "@/lib/roles";
import {
  type CompanySettings,
  EMPTY_COMPANY_SETTINGS,
  getFormattedFactoryAddress,
  getFormattedRegisteredAddress,
  saveCompanySettings,
  uploadCompanyAsset,
  useCompanySettings,
} from "@/lib/company-settings";

export const Route = createFileRoute("/admin/company_settings")({
  head: () => ({
    meta: [{ title: "Company Settings · Precast ERP" }],
  }),
  component: CompanySettingsPage,
});

function Field({
  label,
  required,
  children,
  className = "",
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`space-y-0.5 min-w-0 ${className}`}>
      <Label className="text-[11px] font-medium text-muted-foreground leading-tight">
        {label}
        {required && <span className="text-rose-500 ml-0.5">*</span>}
      </Label>
      {children}
    </div>
  );
}

function SectionHeader({
  icon: Icon,
  title,
  right,
}: {
  icon: typeof Building2;
  title: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 mb-2 border-b border-border">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-foreground flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5 text-primary shrink-0" />
        {title}
      </h2>
      {right}
    </div>
  );
}

function AssetUploadBox({
  label,
  hint,
  url,
  uploading,
  onSelect,
  onRemove,
  disabled,
}: {
  label: string;
  hint: string;
  url: string;
  uploading: boolean;
  onSelect: (file: File) => void;
  onRemove: () => void;
  disabled: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-1 min-w-0">
      <Label className="text-[11px] font-medium text-muted-foreground">{label}</Label>
      <div className="flex items-center gap-2.5 p-2 border border-dashed border-border rounded-lg bg-muted/20">
        <div className="h-12 w-20 rounded-md border border-border bg-background flex items-center justify-center overflow-hidden shrink-0">
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : url ? (
            <img src={url} alt={label} className="max-h-full max-w-full object-contain p-1" />
          ) : (
            <span className="text-[10px] text-muted-foreground">No image</span>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              disabled={disabled || uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onSelect(file);
                e.target.value = "";
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs gap-1"
              disabled={disabled || uploading}
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              {url ? "Replace" : "Upload"}
            </Button>
            {url && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 gap-1"
                disabled={disabled || uploading}
                onClick={onRemove}
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </Button>
            )}
          </div>
          <p className="text-[10px] text-muted-foreground leading-tight">{hint}</p>
        </div>
      </div>
    </div>
  );
}

function CompanySettingsPage() {
  const qc = useQueryClient();
  const { role, isLoading: roleLoading } = useRoleState();
  const isAdmin = role === "Admin";

  const { data: dbSettings, isLoading, error } = useCompanySettings(true);
  const [form, setForm] = useState<CompanySettings>(EMPTY_COMPANY_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingSig, setUploadingSig] = useState(false);

  useEffect(() => {
    if (dbSettings) {
      setForm(dbSettings);
    } else if (dbSettings === null) {
      setForm(EMPTY_COMPANY_SETTINGS);
    }
  }, [dbSettings]);

  const set = <K extends keyof CompanySettings>(key: K, val: CompanySettings[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const handleUpload = async (file: File, kind: "logo" | "signature") => {
    if (!isAdmin) return;
    if (kind === "logo") setUploadingLogo(true);
    else setUploadingSig(true);
    try {
      const publicUrl = await uploadCompanyAsset(file, kind);
      set(kind === "logo" ? "logo_url" : "signature_url", publicUrl);
      toast.success(`${kind === "logo" ? "Logo" : "Signature"} uploaded. Click Save Settings to apply.`);
    } catch (e: any) {
      toast.error(e?.message || `Could not upload ${kind}`);
    } finally {
      if (kind === "logo") setUploadingLogo(false);
      else setUploadingSig(false);
    }
  };

  const copyRegisteredToFactory = () => {
    setForm((prev) => ({
      ...prev,
      factory_address_line1: prev.reg_address_line1,
      factory_address_line2: prev.reg_address_line2,
      factory_city: prev.reg_city,
      factory_state: prev.reg_state,
      factory_pincode: prev.reg_pincode,
    }));
    toast.success("Copied registered office address to factory address");
  };

  const handleSave = async () => {
    if (!isAdmin) {
      toast.error("Only Admin can update company settings.");
      return;
    }
    if (!form.company_name.trim()) {
      toast.error("Company Legal Name is required.");
      return;
    }
    setSaving(true);
    try {
      const saved = await saveCompanySettings(form);
      setForm(saved);
      qc.setQueryData(["company_settings"], saved);
      qc.invalidateQueries({ queryKey: ["company_settings"] });
      toast.success("Company settings saved. All PDF & Excel exports will use these details.");
    } catch (e: any) {
      toast.error(e?.message || "Could not save company settings");
    } finally {
      setSaving(false);
    }
  };

  if (roleLoading || isLoading) {
    return (
      <div className="p-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading company settings…
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4">
        <Card className="p-4 border-rose-300/60 bg-rose-50/40 dark:bg-rose-950/20 text-xs text-rose-700 dark:text-rose-300">
          Could not load <code className="font-mono">public.company_settings</code>:{" "}
          {(error as any)?.message || "Unknown database error"}. Make sure the migration SQL has been executed in Supabase.
        </Card>
      </div>
    );
  }

  const regAddrPreview = getFormattedRegisteredAddress(form);
  const facAddrPreview = getFormattedFactoryAddress(form);

  return (
    <div className="w-full px-2 sm:px-3 py-1.5 space-y-2">
      {/* Live Document Header Preview + Save Bar */}
      <Card className="px-3 py-2">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-14 rounded-md border border-border bg-background flex items-center justify-center overflow-hidden shrink-0">
              {form.logo_url ? (
                <img src={form.logo_url} alt="Company logo" className="max-h-full max-w-full object-contain p-0.5" />
              ) : (
                <Building2 className="h-4 w-4 text-muted-foreground/50" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-foreground truncate leading-tight">
                {form.company_name || "No company name saved yet"}
              </div>
              <div className="text-[11px] text-muted-foreground truncate leading-tight">
                {[form.gstin ? `GSTIN: ${form.gstin}` : "", regAddrPreview || facAddrPreview]
                  .filter(Boolean)
                  .join(" · ") || "Fill in company details below and save to sync across PDF & Excel exports"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isAdmin && (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground bg-muted px-2 py-1 rounded">
                <Lock className="h-3 w-3" /> Read-only
              </span>
            )}
            <Button
              size="sm"
              className="h-8 px-3 text-xs gap-1.5 w-full sm:w-auto"
              onClick={handleSave}
              disabled={!isAdmin || saving || uploadingLogo || uploadingSig}
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? "Saving…" : "Save Settings"}
            </Button>
          </div>
        </div>
      </Card>

      {/* Row 1: Identity & Branding (Left) | Tax & Contact (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-stretch">
        <Card className="lg:col-span-6 p-2.5 flex flex-col min-w-0">
          <SectionHeader icon={Building2} title="Identity & Branding" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <Field label="Company Legal Name" required className="sm:col-span-2">
              <Input
                className="h-8 text-xs"
                value={form.company_name}
                disabled={!isAdmin}
                onChange={(e) => set("company_name", e.target.value)}
                placeholder="Enter registered legal name"
              />
            </Field>
            <Field label="Trade / Display Name">
              <Input
                className="h-8 text-xs"
                value={form.trade_name}
                disabled={!isAdmin}
                onChange={(e) => set("trade_name", e.target.value)}
                placeholder="Short brand name"
              />
            </Field>
            <Field label="Tagline" className="sm:col-span-2 lg:col-span-3">
              <Input
                className="h-8 text-xs"
                value={form.tagline}
                disabled={!isAdmin}
                onChange={(e) => set("tagline", e.target.value)}
                placeholder="e.g. Moulding the Future"
              />
            </Field>
            <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
              <AssetUploadBox
                label="Company Logo"
                hint="PNG, JPG, WEBP or SVG · Max 2 MB · Used in Sidebar, PDF & Excel"
                url={form.logo_url}
                uploading={uploadingLogo}
                disabled={!isAdmin}
                onSelect={(file) => handleUpload(file, "logo")}
                onRemove={() => set("logo_url", "")}
              />
              <AssetUploadBox
                label="Authorized Signature / Stamp"
                hint="PNG, JPG, WEBP or SVG · Max 2 MB · Optional for invoices & reports"
                url={form.signature_url}
                uploading={uploadingSig}
                disabled={!isAdmin}
                onSelect={(file) => handleUpload(file, "signature")}
                onRemove={() => set("signature_url", "")}
              />
            </div>
          </div>
        </Card>

        <div className="lg:col-span-6 flex flex-col gap-2 min-w-0">
          {/* Tax & Statutory Compliance */}
          <Card className="p-2.5">
            <SectionHeader icon={ShieldCheck} title="Tax & Statutory Compliance" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Field label="GSTIN (15-char)">
                <Input
                  className="h-8 text-xs uppercase font-mono"
                  value={form.gstin}
                  disabled={!isAdmin}
                  maxLength={15}
                  onChange={(e) => set("gstin", e.target.value.toUpperCase())}
                  placeholder="33XXXXX0000X1Z5"
                />
              </Field>
              <Field label="PAN (10-char)">
                <Input
                  className="h-8 text-xs uppercase font-mono"
                  value={form.pan}
                  disabled={!isAdmin}
                  maxLength={10}
                  onChange={(e) => set("pan", e.target.value.toUpperCase())}
                  placeholder="XXXXX0000X"
                />
              </Field>
              <Field label="State Name">
                <Input
                  className="h-8 text-xs"
                  value={form.state_name}
                  disabled={!isAdmin}
                  onChange={(e) => set("state_name", e.target.value)}
                  placeholder="Tamil Nadu"
                />
              </Field>
              <Field label="State Code">
                <Input
                  className="h-8 text-xs font-mono"
                  value={form.state_code}
                  disabled={!isAdmin}
                  maxLength={2}
                  onChange={(e) => set("state_code", e.target.value)}
                  placeholder="33"
                />
              </Field>
            </div>
          </Card>

          {/* Contact Details */}
          <Card className="p-2.5">
            <SectionHeader icon={Phone} title="Contact Details" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Field label="Primary Phone">
                <Input
                  className="h-8 text-xs"
                  value={form.phone}
                  disabled={!isAdmin}
                  onChange={(e) => set("phone", e.target.value)}
                  placeholder="+91 ..."
                />
              </Field>
              <Field label="Secondary Phone">
                <Input
                  className="h-8 text-xs"
                  value={form.secondary_phone}
                  disabled={!isAdmin}
                  onChange={(e) => set("secondary_phone", e.target.value)}
                  placeholder="+91 ..."
                />
              </Field>
              <Field label="Official Email">
                <Input
                  type="email"
                  className="h-8 text-xs"
                  value={form.email}
                  disabled={!isAdmin}
                  onChange={(e) => set("email", e.target.value)}
                  placeholder="info@company.com"
                />
              </Field>
              <Field label="Website">
                <Input
                  className="h-8 text-xs"
                  value={form.website}
                  disabled={!isAdmin}
                  onChange={(e) => set("website", e.target.value)}
                  placeholder="https://company.com"
                />
              </Field>
            </div>
          </Card>
        </div>
      </div>

      {/* Row 2: Registered Office Address (Left) | Factory / Casting Yard Address (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-stretch">
        <Card className="lg:col-span-6 p-2.5 min-w-0">
          <SectionHeader icon={MapPin} title="Registered / Corporate Office Address" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <Field label="Address Line 1" className="sm:col-span-2 lg:col-span-3">
              <Input
                className="h-8 text-xs"
                value={form.reg_address_line1}
                disabled={!isAdmin}
                onChange={(e) => set("reg_address_line1", e.target.value)}
                placeholder="Building / Door No / Street"
              />
            </Field>
            <Field label="Address Line 2" className="sm:col-span-2 lg:col-span-3">
              <Input
                className="h-8 text-xs"
                value={form.reg_address_line2}
                disabled={!isAdmin}
                onChange={(e) => set("reg_address_line2", e.target.value)}
                placeholder="Area / Locality"
              />
            </Field>
            <Field label="City">
              <Input
                className="h-8 text-xs"
                value={form.reg_city}
                disabled={!isAdmin}
                onChange={(e) => set("reg_city", e.target.value)}
                placeholder="Chennai"
              />
            </Field>
            <Field label="State">
              <Input
                className="h-8 text-xs"
                value={form.reg_state}
                disabled={!isAdmin}
                onChange={(e) => set("reg_state", e.target.value)}
                placeholder="Tamil Nadu"
              />
            </Field>
            <Field label="Pincode">
              <Input
                className="h-8 text-xs font-mono"
                value={form.reg_pincode}
                disabled={!isAdmin}
                maxLength={10}
                onChange={(e) => set("reg_pincode", e.target.value)}
                placeholder="600037"
              />
            </Field>
          </div>
        </Card>

        <Card className="lg:col-span-6 p-2.5 min-w-0">
          <SectionHeader
            icon={MapPin}
            title="Factory / Casting Yard Address"
            right={
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-[11px] gap-1"
                disabled={!isAdmin}
                onClick={copyRegisteredToFactory}
              >
                <Copy className="h-3 w-3" /> Same as Registered Office
              </Button>
            }
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <Field label="Address Line 1" className="sm:col-span-2 lg:col-span-3">
              <Input
                className="h-8 text-xs"
                value={form.factory_address_line1}
                disabled={!isAdmin}
                onChange={(e) => set("factory_address_line1", e.target.value)}
                placeholder="Survey No / Plant / Yard"
              />
            </Field>
            <Field label="Address Line 2" className="sm:col-span-2 lg:col-span-3">
              <Input
                className="h-8 text-xs"
                value={form.factory_address_line2}
                disabled={!isAdmin}
                onChange={(e) => set("factory_address_line2", e.target.value)}
                placeholder="Industrial Area / Landmark"
              />
            </Field>
            <Field label="City">
              <Input
                className="h-8 text-xs"
                value={form.factory_city}
                disabled={!isAdmin}
                onChange={(e) => set("factory_city", e.target.value)}
                placeholder="Chennai"
              />
            </Field>
            <Field label="State">
              <Input
                className="h-8 text-xs"
                value={form.factory_state}
                disabled={!isAdmin}
                onChange={(e) => set("factory_state", e.target.value)}
                placeholder="Tamil Nadu"
              />
            </Field>
            <Field label="Pincode">
              <Input
                className="h-8 text-xs font-mono"
                value={form.factory_pincode}
                disabled={!isAdmin}
                maxLength={10}
                onChange={(e) => set("factory_pincode", e.target.value)}
                placeholder="600037"
              />
            </Field>
          </div>
        </Card>
      </div>
    </div>
  );
}
