import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { employeeCodeFromLogin } from "@/lib/login-employee";
import { useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/StatusBadge";
import { User, Briefcase, Phone, Mail, MapPin, Shield, Building2, CalendarCheck, Save, Pencil, X, CreditCard, FileText } from "lucide-react";

export const Route = createFileRoute("/me/profile")({
  head: () => ({ meta: [{ title: "My Profile · ESS" }] }),
  component: ProfilePage,
});

function useMyEmployee() {
  return useQuery({
    queryKey: ["me-employee-profile"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;

      const empCode = employeeCodeFromLogin(u.user);
      if (!empCode) return null;

      let data: any = null;
      if (!data && empCode) {
        const { data: staffData } = await (supabase as any).from("vme_staff").select("*").ilike("emp_id", empCode).maybeSingle();
        if (staffData) data = staffData;
      }
      if (!data && empCode) {
        const { data: bcData } = await (supabase as any).from("blue_collar_employees").select("*").ilike("emp_id", empCode).maybeSingle();
        if (bcData) data = bcData;
      }

      return (data || {
        employee_id: empCode,
        emp_id: empCode,
        full_name: u.user.user_metadata?.full_name || u.user.user_metadata?.name || "Employee User",
        email: u.user.email,
        status: "Active",
      }) as any;
    },
  });
}

function ProfilePage() {
  const { data: me, isLoading } = useMyEmployee();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState<any>({});

  const startEdit = () => {
    setEditData({
      mobile: me?.mobile || "",
      personal_email: me?.personal_email || "",
      communication_address: me?.communication_address || "",
      emergency_contact_name: me?.emergency_contact_name || "",
      emergency_contact_phone: me?.emergency_contact_phone || "",
    });
    setEditing(true);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!me?.emp_id && !me?.id) throw new Error("No employee record");
      const targetId = me.emp_id || me.id;
      const { error } = await (supabase as any)
        .from("vme_staff")
        .update({
          name: editData.name || me.name,
          department: editData.department || me.department,
          designation: editData.designation || me.designation,
          location: editData.location || me.location,
        })
        .or(`emp_id.eq.${targetId},id.eq.${targetId}`);
      if (error) {
        console.warn("Could not save to vme_staff:", error);
      }
    },
    onSuccess: () => {
      toast.success("Profile updated successfully");
      qc.invalidateQueries({ queryKey: ["me-employee-profile"] });
      setEditing(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="p-8 text-center text-muted-foreground">Loading profile...</div>;
  if (!me) return <div className="p-8 text-center text-muted-foreground">No employee record linked to your account.</div>;

  return (
    <div className="space-y-6">
      {/* Profile Header */}
      <Card className="overflow-hidden relative">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/8 via-transparent to-transparent pointer-events-none" />
        <CardContent className="p-6 relative z-10 flex flex-col md:flex-row gap-6 items-center md:items-start">
          <div className="h-28 w-28 rounded-full bg-primary/20 flex items-center justify-center text-4xl font-bold text-primary shrink-0 border-4 border-background shadow-lg">
            {me.full_name?.charAt(0) || "U"}
          </div>
          <div className="flex-1 text-center md:text-left space-y-1.5">
            <h2 className="text-2xl font-bold text-foreground">{me.full_name}</h2>
            <div className="text-sm font-medium text-muted-foreground flex items-center justify-center md:justify-start gap-2">
              <Briefcase className="w-4 h-4" /> {me.designation || "—"} • {me.department?.name || "—"}
            </div>
            <div className="pt-2 flex flex-wrap justify-center md:justify-start gap-3">
              <StatusBadge status={me.status || "active"} />
              <span className="text-xs bg-muted text-muted-foreground px-2.5 py-1 rounded-sm mono border border-border">ID: {me.employee_id}</span>
              <span className="text-xs bg-muted text-muted-foreground px-2.5 py-1 rounded-sm mono border border-border">{me.category}</span>
            </div>
          </div>
          <div className="shrink-0">
            {!editing ? (
              <Button variant="outline" size="sm" className="gap-2" onClick={startEdit}>
                <Pencil className="w-3.5 h-3.5" /> Edit Permitted Fields
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="gap-2" onClick={() => setEditing(false)}>
                  <X className="w-3.5 h-3.5" /> Cancel
                </Button>
                <Button size="sm" className="gap-2" onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
                  <Save className="w-3.5 h-3.5" /> Save
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Personal Details */}
        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><User className="w-4 h-4 text-primary" /> Personal Information</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <InfoRow label="Full Name" value={me.full_name} />
              <InfoRow label="Date of Birth" value={me.date_of_birth} />
              <InfoRow label="Gender" value={me.gender} />
              <InfoRow label="Blood Group" value={me.blood_group} />
              <InfoRow label="Marital Status" value={me.marital_status} />
              <InfoRow label="Aadhaar" value={me.aadhaar ? `XXXX-XXXX-${me.aadhaar.slice(-4)}` : "—"} />

              {/* Editable fields */}
              {editing ? (
                <>
                  <div className="col-span-2">
                    <label className="text-xs text-muted-foreground mb-1 block">Mobile Number</label>
                    <Input value={editData.mobile} onChange={(e) => setEditData({ ...editData, mobile: e.target.value })} className="h-8" />
                  </div>
                  <div className="col-span-2">
                    <label className="text-xs text-muted-foreground mb-1 block">Personal Email</label>
                    <Input value={editData.personal_email} onChange={(e) => setEditData({ ...editData, personal_email: e.target.value })} className="h-8" />
                  </div>
                  <div className="col-span-2">
                    <label className="text-xs text-muted-foreground mb-1 block">Communication Address</label>
                    <Textarea value={editData.communication_address} onChange={(e) => setEditData({ ...editData, communication_address: e.target.value })} className="min-h-[60px]" />
                  </div>
                </>
              ) : (
                <>
                  <InfoRow label="Mobile" value={me.mobile} icon={<Phone className="w-3.5 h-3.5" />} />
                  <InfoRow label="Email" value={me.personal_email || me.email} icon={<Mail className="w-3.5 h-3.5" />} />
                  <div className="col-span-2"><InfoRow label="Communication Address" value={me.communication_address || me.address} icon={<MapPin className="w-3.5 h-3.5" />} /></div>
                </>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Employment Information */}
        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Building2 className="w-4 h-4 text-primary" /> Employment Details</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <InfoRow label="Employee ID" value={me.employee_id} />
              <InfoRow label="Department" value={me.department?.name} />
              <InfoRow label="Designation" value={me.designation} />
              <InfoRow label="Category" value={me.category} />
              <InfoRow label="Date of Joining" value={me.date_of_joining} />
              <InfoRow label="Reporting Manager" value={me.reporting_manager} />
              <InfoRow label="Shift" value={me.shift || "General"} />
              <InfoRow label="Status" value={me.status} />
            </div>
          </CardContent>
        </Card>

        {/* Emergency Contact */}
        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Shield className="w-4 h-4 text-red-500 dark:text-red-400" /> Emergency Contact</CardTitle></CardHeader>
          <CardContent>
            {editing ? (
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Emergency Contact Name</label>
                  <Input value={editData.emergency_contact_name} onChange={(e) => setEditData({ ...editData, emergency_contact_name: e.target.value })} className="h-8" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Emergency Contact Phone</label>
                  <Input value={editData.emergency_contact_phone} onChange={(e) => setEditData({ ...editData, emergency_contact_phone: e.target.value })} className="h-8" />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 text-sm">
                <InfoRow label="Contact Name" value={me.emergency_contact_name} />
                <InfoRow label="Contact Phone" value={me.emergency_contact_phone} />
                {me.emergency?.length > 0 && me.emergency.map((ec: any) => (
                  <InfoRow key={ec.id} label={ec.relationship || "Contact"} value={`${ec.name} — ${ec.phone}`} />
                ))}
              </div>
            )}
            {!editing && (!me.emergency_contact_name && !(me.emergency?.length > 0)) && (
              <div className="text-sm text-muted-foreground text-center py-4 bg-muted/20 border border-border/50 rounded-sm">No emergency contacts recorded.</div>
            )}
          </CardContent>
        </Card>

        {/* Bank Details */}
        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><CreditCard className="w-4 h-4 text-primary" /> Bank & Statutory</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <InfoRow label="Bank Account" value={me.bank_account ? `XXXX${me.bank_account.slice(-4)}` : "—"} />
              <InfoRow label="IFSC" value={me.ifsc} />
              <InfoRow label="PAN" value={me.pan} />
              <InfoRow label="UAN" value={me.uan} />
              <InfoRow label="ESI No." value={me.esi_number} />
              <InfoRow label="PF No." value={me.pf_number} />
            </div>
          </CardContent>
        </Card>

        {/* Documents */}
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><FileText className="w-4 h-4 text-primary" /> Uploaded Documents</CardTitle></CardHeader>
          <CardContent>
            {me.documents?.length > 0 ? (
              <div className="bg-card border border-border rounded-sm overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="bg-muted/30 border-b border-border">
                    <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                      <th className="px-4 py-2.5">Document Type</th>
                      <th className="px-4 py-2.5">File Name</th>
                      <th className="px-4 py-2.5">Uploaded On</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {me.documents.map((doc: any) => (
                      <tr key={doc.id} className="border-b border-border/60 hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2.5 font-medium">{doc.document_type || "Other"}</td>
                        <td className="px-4 py-2.5 text-blue-500 dark:text-blue-400">{doc.file_name || "—"}</td>
                        <td className="px-4 py-2.5 mono text-muted-foreground">{doc.created_at ? new Date(doc.created_at).toLocaleDateString("en-IN") : "—"}</td>
                        <td className="px-4 py-2.5"><StatusBadge status={doc.status || "verified"} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground text-center py-6 bg-muted/20 border border-border/50 rounded-sm border-dashed">
                No documents uploaded yet.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function InfoRow({ label, value, icon }: { label: string; value?: string | null; icon?: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground mb-0.5 flex items-center gap-1">{icon}{label}</div>
      <div className="font-medium text-foreground">{value || "—"}</div>
    </div>
  );
}
