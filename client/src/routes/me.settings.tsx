import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { authClient } from "@/lib/auth-client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import { apiFetch, changeOwnPassword } from "@/lib/express-auth";
import { employeeCodeFromEmail } from "@/lib/login-employee";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Lock, Sun, Moon, Globe, LogOut, Monitor, Shield, Eye, EyeOff } from "lucide-react";
import { useTheme, setTheme, type Theme } from "@/lib/theme";
import bcrypt from "bcryptjs";

export const Route = createFileRoute("/me/settings")({
  head: () => ({ meta: [{ title: "Settings · ESS" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <div className="w-full max-w-6xl mx-auto space-y-6">
      <Card className="bg-muted/20 border-none shadow-none">
        <CardHeader className="px-0 pt-0">
          <CardTitle className="text-2xl">Account Settings</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <ChangePasswordSection />
            <ThemeSection />
            <LanguageSection />
            <SessionSection />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function ChangePasswordSection() {
  const [current, setCurrent] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [loading, setLoading] = useState(false);

  // Persist hint dismissal in localStorage once updated
  const [hideHint, setHideHint] = useState<boolean>(() => {
    return localStorage.getItem("ess_password_changed") === "true";
  });

  const { data: empData } = useQuery({
    queryKey: ["current_employee_id"],
    queryFn: async () => {
      const { data: { session } } = await authClient.getSession();
      if (!session?.user?.id) return null;

      // Email only: this page changes a password, so it must not trust the editable user metadata
      const empCode = employeeCodeFromEmail(session.user);

      if (EXPRESS_AUTH) {
        const { isDefault } = await apiFetch<{ isDefault: boolean }>("/api/auth/password-status");
        return { password: "", employee_id: empCode, isDefault };
      }

      let password = "";
      if (empCode) {
        const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
        const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

        // Check all 4 HR tables directly for the stored password hash
        const [staffRes, bcRes, mgmtRes, subRes] = await Promise.all([
          (supabase as any)
            .from("vme_staff")
            .select("password")
            .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
            .maybeSingle(),
          (supabase as any)
            .from("blue_collar_employees")
            .select("password")
            .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
            .maybeSingle(),
          (supabase as any)
            .from("vme_management")
            .select("password")
            .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
            .maybeSingle(),
          (supabase as any)
            .from("subcontractor_labour")
            .select("password")
            .or(`employee_code.eq.${empCode},employee_code.eq.${unpadded},employee_code.eq.${padded}`)
            .maybeSingle(),
        ]);

        password =
          staffRes.data?.password ||
          bcRes.data?.password ||
          mgmtRes.data?.password ||
          subRes.data?.password ||
          "";
      }
      return { password, employee_id: empCode, isDefault: false };
    }
  });

  // Check if current password in database is no longer equal to plain empCode
  const isDefaultPassword = useMemo(() => {
    if (EXPRESS_AUTH) return Boolean(empData?.isDefault);
    if (!empData?.employee_id || !empData?.password) return false;
    // Default password is plain text empCode or bcrypt hash of empCode
    return empData.password === empData.employee_id || bcrypt.compareSync(empData.employee_id, empData.password);
  }, [empData]);

  const handleChange = async () => {
    if (!current) { toast.error("Please enter your current password"); return; }
    if (!newPw) { toast.error("Please enter a new password"); return; }
    if (newPw.length < 5) { toast.error("New password must be at least 5 characters"); return; }
    if (newPw !== confirm) { toast.error("Passwords do not match"); return; }

    if (EXPRESS_AUTH) {
      setLoading(true);
      try {
        await changeOwnPassword(current, newPw);
        toast.success("Password updated. Other devices have been signed out.");
        setCurrent(""); setNewPw(""); setConfirm("");
        localStorage.setItem("ess_password_changed", "true");
        setHideHint(true);
      } catch (e: any) {
        toast.error(e.message || "Failed to update password");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (empData?.password) {
      const isMatch = bcrypt.compareSync(current, empData.password) || current === empData.password;
      if (!isMatch) {
        toast.error("Incorrect current password");
        return;
      }
    }
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();

      // Extract emp_code if available
      let empCode = empData?.employee_id || "";
      if (!empCode && user?.email && user.email.endsWith("@employee.precast.erp")) {
        empCode = user.email.split("@")[0].toUpperCase();
      }

      // Only update Supabase Auth password if this is a standard user (not an employee using the dummy email)
      if (!empCode) {
        const { error } = await supabase.auth.updateUser({ password: newPw });
        if (error) throw error;
      }

      // Persist permanently to employee_code DB table
      if (empCode) {
        const salt = bcrypt.genSaltSync(10);
        const hashedNewPassword = bcrypt.hashSync(newPw, salt);
        const { error: dbErr } = await (supabase as any).rpc("change_employee_password", {
          _emp_code: empCode,
          _new_password: hashedNewPassword
        });

        if (dbErr) {
          throw new Error("Could not update password in database: " + dbErr.message);
        }
      }

      toast.success("Password updated successfully!");
      setCurrent(""); setNewPw(""); setConfirm("");
      localStorage.setItem("ess_password_changed", "true");
      setHideHint(true);
    } catch (e: any) {
      toast.error(e.message || "Failed to update password");
    } finally {
      setLoading(false);
    }
  };

  const showInitialHint = empData?.employee_id && isDefaultPassword && !hideHint;

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2"><Lock className="w-4 h-4 text-primary" /> Change Password</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {showInitialHint && (
          <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-md p-3 text-sm text-blue-700 dark:text-blue-300">
            <strong>Hint:</strong> Your initial password set by HR is your Employee ID (<strong>{empData.employee_id}</strong>). Please change it to something secure.
          </div>
        )}
        <div>
          <label className="text-xs text-muted-foreground mb-1 block font-medium">Current Password</label>
          <div className="relative">
            <Input
              type={showPw ? "text" : "password"}
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              placeholder="Enter current password"
              className="h-9 pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPw(!showPw)}
              className="absolute right-3 top-2 text-muted-foreground hover:text-foreground"
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">New Password</label>
            <div className="relative">
              <Input
                type={showNewPw ? "text" : "password"}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="Minimum 5 characters"
                className="h-9 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowNewPw(!showNewPw)}
                className="absolute right-3 top-2 text-muted-foreground hover:text-foreground"
              >
                {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Confirm New Password</label>
            <div className="relative">
              <Input
                type={showConfirmPw ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Re-enter password"
                className="h-9 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPw(!showConfirmPw)}
                className="absolute right-3 top-2 text-muted-foreground hover:text-foreground"
              >
                {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
        <div className="flex justify-end pt-2">
          <Button size="sm" onClick={handleChange} disabled={loading}>
            {loading ? "Updating..." : "Update Password"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ThemeSection() {
  const theme = useTheme();

  const themes: { value: Theme; label: string; icon: any; desc: string }[] = [
    { value: "dark", label: "Dark Mode", icon: Moon, desc: "Easier on the eyes in low-light environments" },
    { value: "light", label: "Light Mode", icon: Sun, desc: "Best for well-lit environments" },
  ];

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2"><Monitor className="w-4 h-4 text-primary" /> Appearance</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-4">
          {themes.map((t) => (
            <button
              key={t.value}
              onClick={() => setTheme(t.value)}
              className={`p-4 rounded-lg border-2 transition-all text-left ${theme === t.value
                ? "border-primary bg-primary/5 shadow-sm"
                : "border-border hover:border-primary/30 bg-card"
                }`}
            >
              <div className="flex items-center gap-3 mb-2">
                <t.icon className={`w-5 h-5 ${theme === t.value ? "text-primary" : "text-muted-foreground"}`} />
                <span className="font-medium text-sm">{t.label}</span>
              </div>
              <p className="text-xs text-muted-foreground">{t.desc}</p>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function LanguageSection() {
  const [lang, setLang] = useState(() => localStorage.getItem("app_lang") || "en");

  const handleLangChange = (v: string) => {
    setLang(v);
    localStorage.setItem("app_lang", v);
    
    // Set Google Translate cookie
    const domain = window.location.hostname;
    // Set for both root path and domain to ensure it overrides properly
    document.cookie = `googtrans=/en/${v}; path=/;`;
    document.cookie = `googtrans=/en/${v}; path=/; domain=${domain};`;
    
    toast.success("Language preference saved");
    
    // Instantly reload to apply the translation
    setTimeout(() => {
      window.location.reload();
    }, 300);
  };

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2"><Globe className="w-4 h-4 text-primary" /> Language</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4">
          <Select value={lang} onValueChange={handleLangChange}>
            <SelectTrigger className="w-64 h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="en">English</SelectItem>
              <SelectItem value="hi">हिन्दी (Hindi)</SelectItem>
              <SelectItem value="ta">தமிழ் (Tamil)</SelectItem>
              <SelectItem value="te">తెలుగు (Telugu)</SelectItem>
              <SelectItem value="mr">मराठी (Marathi)</SelectItem>
              <SelectItem value="bn">বাংলা (Bengali)</SelectItem>
              <SelectItem value="gu">ગુજરાતી (Gujarati)</SelectItem>
              <SelectItem value="kn">ಕನ್ನಡ (Kannada)</SelectItem>
              <SelectItem value="ml">മലയാളം (Malayalam)</SelectItem>
              <SelectItem value="or">ଓଡ଼ିଆ (Odia)</SelectItem>
              <SelectItem value="pa">ਪੰਜਾਬੀ (Punjabi)</SelectItem>
              <SelectItem value="as">অসমীয়া (Assamese)</SelectItem>
              <SelectItem value="ur">اردو (Urdu)</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground">Changes will apply on next reload.</span>
        </div>
      </CardContent>
    </Card>
  );
}

function SessionSection() {
  const [loading, setLoading] = useState(false);

  const handleLogout = async () => {
    setLoading(true);
    try {
      const { error } = await authClient.signOut();
      if (EXPRESS_AUTH && error) throw error;
      toast.success("Signed out");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2"><Shield className="w-4 h-4 text-primary" /> Session Management</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between py-2">
          <div>
            <div className="text-sm font-medium">Current Session</div>
            <div className="text-xs text-muted-foreground mt-0.5">
              You are currently logged in. Sign out to end this session on this device.
            </div>
          </div>
          <Button
            variant="destructive"
            size="sm"
            className="gap-2"
            onClick={handleLogout}
            disabled={loading}
          >
            <LogOut className="w-3.5 h-3.5" />
            {loading ? "Signing out..." : "Sign Out"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
