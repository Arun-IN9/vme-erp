import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Building2,
  User,
  Plus,
  Search,
  Edit2,
  Trash2,
  FileSpreadsheet,
  RotateCcw,
  Eye,
  CheckCircle2,
  Phone,
  Mail,
  CreditCard,
  Landmark,
  X,
  Copy,
  Check,
  Receipt,
  RefreshCw
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { exportRowsToExcel } from "@/lib/excel";

export const Route = createFileRoute("/vendor-master")({
  head: () => ({ meta: [{ title: "Vendor Master · Precast ERP" }] }),
  component: VendorMasterPage,
});

export const PAYMENT_TERMS_OPTIONS = [
  "100% Advance",
  "50% advance + 50% dispatch",
  "50% Advance + 50% After Delivery",
  "100% after Dispatch",
  "100% After Delivery",
] as const;

export type PaymentTerm = (typeof PAYMENT_TERMS_OPTIONS)[number];
export type VendorType = "Business" | "Individual";
export type VendorStatus = "Active" | "Inactive";

export interface Vendor {
  id: string;
  vendor_id: string;
  vendor_name: string;
  company_name: string;
  vendor_type: VendorType;
  mobile: string;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  gst_no: string | null;
  pan_no?: string | null;
  credit_limit: number;
  payment_terms: PaymentTerm;
  bank_name: string | null;
  account_number: string | null;
  ifsc_code: string | null;
  branch: string | null;
  status: VendorStatus;
  remarks?: string | null;
  created_at?: string;
  updated_at?: string;
}

const DEFAULT_FORM: Omit<Vendor, "id"> = {
  vendor_id: "",
  vendor_name: "",
  company_name: "",
  vendor_type: "Business", // Default Business as requested
  mobile: "",
  email: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
  gst_no: "",
  pan_no: "",
  credit_limit: 0,
  payment_terms: "100% Advance",
  bank_name: "",
  account_number: "",
  ifsc_code: "",
  branch: "",
  status: "Active",
  remarks: "",
};

export function VendorMasterPage() {
  const queryClient = useQueryClient();

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [termFilter, setTermFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Modal states
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [selectedVendorForView, setSelectedVendorForView] = useState<Vendor | null>(null);
  const [editingVendorId, setEditingVendorId] = useState<string | null>(null);
  const [formData, setFormData] = useState<Omit<Vendor, "id">>(DEFAULT_FORM);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // 1. Direct Supabase Query from site_daily_suppliers (Strictly Database, Zero Mocks)
  const { data: vendors = [], isLoading, refetch, isFetching } = useQuery<Vendor[]>({
    queryKey: ["site_daily_suppliers_as_vendors"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("site_daily_suppliers")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        toast.error(`Database error: ${error.message}`);
        throw error;
      }

      // Map rows ensuring legacy suppliers and new vendors both display completely
      const mapped = (data || []).map((row: any) => ({
        ...row,
        vendor_id: row.vendor_id || (row.id ? `VND-${row.id.substring(0, 4).toUpperCase()}` : "VND-0000"),
        vendor_name: row.vendor_name || row.contact_person || row.name || "Vendor",
        company_name: row.company_name || row.name || "Vendor",
        vendor_type: (row.vendor_type as VendorType) || "Business",
        mobile: row.mobile || row.phone || "",
        email: row.email || "",
        address: row.address || "",
        city: row.city || "",
        state: row.state || "",
        pincode: row.pincode || "",
        gst_no: row.gst_no || row.gst_details || "",
        pan_no: row.pan_no || "",
        credit_limit: Number(row.credit_limit) || 0,
        payment_terms: (row.payment_terms as PaymentTerm) || "100% Advance",
        bank_name: row.bank_name || "",
        account_number: row.account_number || "",
        ifsc_code: row.ifsc_code || "",
        branch: row.branch || "",
        status: (row.status as VendorStatus) || (row.active === false ? "Inactive" : "Active"),
        remarks: row.remarks || "",
      })) as Vendor[];

      return mapped;
    },
  });

  // Calculate Next Suggested Vendor ID based on DB records
  const nextSuggestedId = useMemo(() => {
    let maxNum = 0;
    vendors.forEach((v) => {
      const match = v.vendor_id?.match(/VND-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    });
    return `VND-${String(maxNum + 1).padStart(4, "0")}`;
  }, [vendors]);

  // Open "Upcoming Vendor Entry" (Create)
  const handleOpenCreate = () => {
    setEditingVendorId(null);
    setFormData({
      ...DEFAULT_FORM,
      vendor_id: nextSuggestedId,
      vendor_type: "Business", // Default Business as requested
    });
    setIsDialogOpen(true);
  };

  // Open "Edit Existing Vendor"
  const handleOpenEdit = (vendor: Vendor) => {
    setEditingVendorId(vendor.id);
    setFormData({
      vendor_id: vendor.vendor_id || "",
      vendor_name: vendor.vendor_name || "",
      company_name: vendor.company_name || "",
      vendor_type: vendor.vendor_type || "Business",
      mobile: vendor.mobile || "",
      email: vendor.email || "",
      address: vendor.address || "",
      city: vendor.city || "",
      state: vendor.state || "",
      pincode: vendor.pincode || "",
      gst_no: vendor.gst_no || "",
      pan_no: vendor.pan_no || "",
      credit_limit: Number(vendor.credit_limit) || 0,
      payment_terms: vendor.payment_terms || "100% Advance",
      bank_name: vendor.bank_name || "",
      account_number: vendor.account_number || "",
      ifsc_code: vendor.ifsc_code || "",
      branch: vendor.branch || "",
      status: vendor.status || "Active",
      remarks: vendor.remarks || "",
    });
    setIsDialogOpen(true);
  };

  // Open Quick View
  const handleOpenView = (vendor: Vendor) => {
    setSelectedVendorForView(vendor);
    setIsViewOpen(true);
  };

  // Copy helper
  const handleCopyText = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success(`Copied: ${text}`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // 2. Direct Supabase Insert Mutation into site_daily_suppliers
  const createMutation = useMutation({
    mutationFn: async (payload: Omit<Vendor, "id">) => {
      const compName = payload.company_name.trim();
      const vName = payload.vendor_name.trim();
      const { data, error } = await (supabase as any)
        .from("site_daily_suppliers")
        .insert({
          name: compName || vName || "Vendor",
          vendor_id: payload.vendor_id.trim().toUpperCase(),
          vendor_name: vName,
          company_name: compName,
          vendor_type: payload.vendor_type,
          mobile: payload.mobile.trim(),
          email: payload.email?.trim() || null,
          address: payload.address?.trim() || null,
          city: payload.city?.trim() || null,
          state: payload.state?.trim() || null,
          pincode: payload.pincode?.trim() || null,
          gst_no: payload.gst_no?.trim().toUpperCase() || null,
          gst_details: payload.gst_no?.trim().toUpperCase() || null,
          pan_no: payload.pan_no?.trim().toUpperCase() || null,
          credit_limit: Number(payload.credit_limit) || 0,
          payment_terms: payload.payment_terms,
          bank_name: payload.bank_name?.trim() || null,
          account_number: payload.account_number?.trim() || null,
          ifsc_code: payload.ifsc_code?.trim().toUpperCase() || null,
          branch: payload.branch?.trim() || null,
          status: payload.status,
          active: payload.status === "Active",
          remarks: payload.remarks?.trim() || null,
        })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (newRecord) => {
      queryClient.invalidateQueries({ queryKey: ["site_daily_suppliers_as_vendors"] });
      queryClient.invalidateQueries({ queryKey: ["db_suppliers"] });
      queryClient.invalidateQueries({ queryKey: ["active_suppliers_and_vendors"] });
      queryClient.invalidateQueries({ queryKey: ["active_suppliers_and_vendors_factory"] });
      queryClient.invalidateQueries({ queryKey: ["db_site_daily_suppliers_for_purchases"] });
      toast.success(`Vendor ${newRecord.vendor_id || newRecord.name} saved directly to Suppliers!`);
      setIsDialogOpen(false);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to create vendor in database");
    },
  });

  // 3. Direct Supabase Update Mutation into site_daily_suppliers
  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Omit<Vendor, "id"> }) => {
      const compName = data.company_name.trim();
      const vName = data.vendor_name.trim();
      const { data: updated, error } = await (supabase as any)
        .from("site_daily_suppliers")
        .update({
          name: compName || vName || "Vendor",
          vendor_id: data.vendor_id.trim().toUpperCase(),
          vendor_name: vName,
          company_name: compName,
          vendor_type: data.vendor_type,
          mobile: data.mobile.trim(),
          email: data.email?.trim() || null,
          address: data.address?.trim() || null,
          city: data.city?.trim() || null,
          state: data.state?.trim() || null,
          pincode: data.pincode?.trim() || null,
          gst_no: data.gst_no?.trim().toUpperCase() || null,
          gst_details: data.gst_no?.trim().toUpperCase() || null,
          pan_no: data.pan_no?.trim().toUpperCase() || null,
          credit_limit: Number(data.credit_limit) || 0,
          payment_terms: data.payment_terms,
          bank_name: data.bank_name?.trim() || null,
          account_number: data.account_number?.trim() || null,
          ifsc_code: data.ifsc_code?.trim().toUpperCase() || null,
          branch: data.branch?.trim() || null,
          status: data.status,
          active: data.status === "Active",
          remarks: data.remarks?.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return updated;
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["site_daily_suppliers_as_vendors"] });
      queryClient.invalidateQueries({ queryKey: ["db_suppliers"] });
      queryClient.invalidateQueries({ queryKey: ["active_suppliers_and_vendors"] });
      queryClient.invalidateQueries({ queryKey: ["active_suppliers_and_vendors_factory"] });
      queryClient.invalidateQueries({ queryKey: ["db_site_daily_suppliers_for_purchases"] });
      toast.success(`Vendor ${updated.vendor_id || updated.name} updated successfully!`);
      setIsDialogOpen(false);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to update vendor in database");
    },
  });

  // 4. Direct Supabase Delete Mutation from site_daily_suppliers
  const deleteMutation = useMutation({
    mutationFn: async (vendor: Vendor) => {
      const { error } = await (supabase as any)
        .from("site_daily_suppliers")
        .delete()
        .eq("id", vendor.id);

      if (error) throw error;
      return vendor.id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["site_daily_suppliers_as_vendors"] });
      queryClient.invalidateQueries({ queryKey: ["db_suppliers"] });
      queryClient.invalidateQueries({ queryKey: ["active_suppliers_and_vendors"] });
      queryClient.invalidateQueries({ queryKey: ["active_suppliers_and_vendors_factory"] });
      queryClient.invalidateQueries({ queryKey: ["db_site_daily_suppliers_for_purchases"] });
      toast.success("Vendor deleted from Suppliers.");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete vendor from database");
    },
  });

  // Handle Form Submission
  const handleSaveVendor = (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.vendor_id.trim()) {
      toast.error("Vendor ID is required.");
      return;
    }
    if (!formData.vendor_name.trim()) {
      toast.error("Vendor Contact Name is required.");
      return;
    }
    if (!formData.company_name.trim()) {
      toast.error("Company Name is required.");
      return;
    }
    if (!formData.mobile.trim()) {
      toast.error("Mobile Number is required.");
      return;
    }

    if (editingVendorId) {
      updateMutation.mutate({ id: editingVendorId, data: formData });
    } else {
      createMutation.mutate(formData);
    }
  };

  // Filtered vendors list
  const filteredVendors = useMemo(() => {
    return vendors.filter((v) => {
      const q = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !q ||
        v.vendor_id?.toLowerCase().includes(q) ||
        v.vendor_name?.toLowerCase().includes(q) ||
        v.company_name?.toLowerCase().includes(q) ||
        v.mobile?.toLowerCase().includes(q) ||
        v.email?.toLowerCase().includes(q) ||
        v.gst_no?.toLowerCase().includes(q) ||
        v.bank_name?.toLowerCase().includes(q);

      const matchesType =
        typeFilter === "ALL" || v.vendor_type?.toUpperCase() === typeFilter.toUpperCase();

      const matchesTerm =
        termFilter === "ALL" || v.payment_terms === termFilter;

      const matchesStatus =
        statusFilter === "ALL" || v.status?.toUpperCase() === statusFilter.toUpperCase();

      return matchesSearch && matchesType && matchesTerm && matchesStatus;
    });
  }, [vendors, searchTerm, typeFilter, termFilter, statusFilter]);

  // Statistics KPI calculations
  const stats = useMemo(() => {
    const total = vendors.length;
    const businessCount = vendors.filter((v) => v.vendor_type === "Business").length;
    const individualCount = vendors.filter((v) => v.vendor_type === "Individual").length;
    const activeCount = vendors.filter((v) => v.status === "Active").length;
    const totalCreditLimit = vendors.reduce(
      (acc, v) => acc + (Number(v.credit_limit) || 0),
      0
    );

    return {
      total,
      businessCount,
      individualCount,
      activeCount,
      totalCreditLimit,
    };
  }, [vendors]);

  // Excel Export
  const handleExportExcel = () => {
    if (filteredVendors.length === 0) {
      toast.error("No vendor records to export.");
      return;
    }

    exportRowsToExcel(
      filteredVendors as any[],
      [
        { header: "Vendor ID", key: "vendor_id" as any },
        { header: "Vendor Name", key: "vendor_name" as any },
        { header: "Company Name", key: "company_name" as any },
        { header: "Type", key: "vendor_type" as any },
        { header: "Mobile", key: "mobile" as any },
        { header: "Email", key: "email" as any },
        { header: "Address", key: "address" as any },
        { header: "City", key: "city" as any },
        { header: "State", key: "state" as any },
        { header: "Pincode", key: "pincode" as any },
        { header: "GST No", key: "gst_no" as any },
        { header: "Credit Limit (INR)", key: "credit_limit" as any },
        { header: "Payment Terms", key: "payment_terms" as any },
        { header: "Bank Name", key: "bank_name" as any },
        { header: "Account Number", key: "account_number" as any },
        { header: "IFSC Code", key: "ifsc_code" as any },
        { header: "Branch", key: "branch" as any },
        { header: "Status", key: "status" as any },
      ],
      `Vendor_Master_DB_${new Date().toISOString().split("T")[0]}`
    );
    toast.success("Vendor list exported to Excel!");
  };

  // Payment Term Badge Helper
  const renderPaymentTermBadge = (term: PaymentTerm) => {
    let colorClass = "bg-primary/10 text-primary border-primary/20";
    if (term === "100% Advance") {
      colorClass = "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20";
    } else if (term.includes("50% advance")) {
      colorClass = "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20";
    } else if (term.includes("50% Advance + 50% After Delivery")) {
      colorClass = "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20";
    } else if (term === "100% after Dispatch") {
      colorClass = "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
    } else if (term === "100% After Delivery") {
      colorClass = "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
    }

    return (
      <Badge variant="outline" className={`font-medium text-xs px-2.5 py-0.5 rounded-full ${colorClass}`}>
        {term}
      </Badge>
    );
  };

  return (
    <div className="flex flex-col min-h-screen bg-background">
      {/* 1. Page Header */}
      <PageHeader
        title="Vendor Master"
        subtitle="Manage approved suppliers, procurement partners, upcoming vendor onboarding, and credit terms"
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
              className="gap-1.5 shadow-sm"
              title="Refresh from Database"
            >
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin text-primary" : "text-muted-foreground"}`} />
              <span>Refresh</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              className="gap-1.5 shadow-sm"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              <span>Export Excel</span>
            </Button>
            <Button
              size="sm"
              onClick={handleOpenCreate}
              className="gap-1.5 bg-primary text-primary-foreground shadow-sm hover:opacity-95"
            >
              <Plus className="h-4 w-4" />
              <span>Upcoming Vendor</span>
            </Button>
          </div>
        }
      />

      <div className="p-6 space-y-6 w-full">
        {/* 2. KPI / Metrics Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <Card className="border border-border/70 shadow-sm bg-card hover:border-primary/40 transition-all">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Total Vendors
                </p>
                <h3 className="text-2xl font-bold mt-1 text-foreground">{stats.total}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Stored in Database</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <Building2 className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border border-border/70 shadow-sm bg-card hover:border-blue-500/40 transition-all">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Business Entities
                </p>
                <h3 className="text-2xl font-bold mt-1 text-blue-600 dark:text-blue-400">
                  {stats.businessCount}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Corporate / Pvt Ltd / LLP</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400">
                <Building2 className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border border-border/70 shadow-sm bg-card hover:border-purple-500/40 transition-all">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Individuals
                </p>
                <h3 className="text-2xl font-bold mt-1 text-purple-600 dark:text-purple-400">
                  {stats.individualCount}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Proprietorship / Persons</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-purple-500/10 flex items-center justify-center text-purple-600 dark:text-purple-400">
                <User className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border border-border/70 shadow-sm bg-card hover:border-emerald-500/40 transition-all">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Active Vendors
                </p>
                <h3 className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                  {stats.activeCount}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Approved for PO</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border border-border/70 shadow-sm bg-card hover:border-amber-500/40 transition-all">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Total Credit Limit
                </p>
                <h3 className="text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400">
                  ₹{(stats.totalCreditLimit / 100000).toFixed(1)}L
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Authorized exposure</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <CreditCard className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* 3. Search & Filter Bar */}
        <Card className="border border-border/70 shadow-sm bg-card/60 backdrop-blur-sm">
          <CardContent className="p-4">
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              {/* Search input */}
              <div className="relative flex-1 min-w-[240px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by Vendor ID, Name, Company, GST, Mobile, Bank..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 pr-8 h-9 text-sm"
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Type Filter */}
                <div className="w-36">
                  <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Entity Type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Types</SelectItem>
                      <SelectItem value="Business">Business</SelectItem>
                      <SelectItem value="Individual">Individual</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Payment Terms Filter */}
                <div className="w-48">
                  <Select value={termFilter} onValueChange={setTermFilter}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Payment Terms" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Payment Terms</SelectItem>
                      {PAYMENT_TERMS_OPTIONS.map((term) => (
                        <SelectItem key={term} value={term}>
                          {term}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Status Filter */}
                <div className="w-32">
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Status</SelectItem>
                      <SelectItem value="Active">Active</SelectItem>
                      <SelectItem value="Inactive">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Reset Filters */}
                {(searchTerm || typeFilter !== "ALL" || termFilter !== "ALL" || statusFilter !== "ALL") && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearchTerm("");
                      setTypeFilter("ALL");
                      setTermFilter("ALL");
                      setStatusFilter("ALL");
                    }}
                    className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 4. Vendors Table */}
        <Card className="border border-border/70 shadow-sm overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead className="w-[120px] font-semibold text-xs text-muted-foreground">Vendor ID</TableHead>
                  <TableHead className="min-w-[200px] font-semibold text-xs text-muted-foreground">Vendor & Company</TableHead>
                  <TableHead className="w-[110px] font-semibold text-xs text-muted-foreground">Type</TableHead>
                  <TableHead className="min-w-[180px] font-semibold text-xs text-muted-foreground">Contact Details</TableHead>
                  <TableHead className="min-w-[170px] font-semibold text-xs text-muted-foreground">GST & Credit Limit</TableHead>
                  <TableHead className="min-w-[200px] font-semibold text-xs text-muted-foreground">Payment Terms</TableHead>
                  <TableHead className="min-w-[220px] font-semibold text-xs text-muted-foreground">Bank Details</TableHead>
                  <TableHead className="w-[90px] font-semibold text-xs text-muted-foreground">Status</TableHead>
                  <TableHead className="w-[110px] text-right font-semibold text-xs text-muted-foreground">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={9} className="h-40 text-center text-muted-foreground">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <div className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                        <span className="text-sm">Connecting to database & loading vendors...</span>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : filteredVendors.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="h-48 text-center text-muted-foreground">
                      <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                        <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
                          <Building2 className="h-6 w-6" />
                        </div>
                        <h4 className="font-semibold text-foreground text-sm">No vendors found in database</h4>
                        <p className="text-xs text-muted-foreground">
                          {searchTerm
                            ? "No vendors matched your search criteria."
                            : "Your database vendor table is currently empty. Click below to add an upcoming vendor."}
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={handleOpenCreate}
                          className="mt-2 text-xs gap-1.5"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add Upcoming Vendor</span>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredVendors.map((vendor) => (
                    <TableRow key={vendor.id} className="hover:bg-muted/30 transition-colors">
                      {/* Vendor ID */}
                      <TableCell className="font-mono text-xs font-semibold text-foreground">
                        <span className="inline-flex items-center gap-1.5 bg-muted/70 px-2 py-0.5 rounded text-xs">
                          {vendor.vendor_id}
                        </span>
                      </TableCell>

                      {/* Vendor Name & Company */}
                      <TableCell>
                        <div className="space-y-0.5">
                          <div
                            className="font-medium text-sm text-foreground hover:text-primary cursor-pointer"
                            onClick={() => handleOpenView(vendor)}
                          >
                            {vendor.company_name}
                          </div>
                          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <span>{vendor.vendor_name}</span>
                            {vendor.city && (
                              <>
                                <span>•</span>
                                <span className="text-[11px]">{vendor.city}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      {/* Type (Business / Individual) */}
                      <TableCell>
                        {vendor.vendor_type === "Individual" ? (
                          <Badge variant="secondary" className="gap-1 font-normal text-xs py-0.5 px-2 bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20">
                            <User className="h-3 w-3" />
                            <span>Individual</span>
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="gap-1 font-normal text-xs py-0.5 px-2 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20">
                            <Building2 className="h-3 w-3" />
                            <span>Business</span>
                          </Badge>
                        )}
                      </TableCell>

                      {/* Contact Info (Mobile, Email) */}
                      <TableCell>
                        <div className="space-y-1 text-xs">
                          <div className="flex items-center gap-1.5 text-foreground font-mono">
                            <Phone className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                            <a href={`tel:${vendor.mobile}`} className="hover:underline">
                              {vendor.mobile}
                            </a>
                          </div>
                          {vendor.email && (
                            <div className="flex items-center gap-1.5 text-muted-foreground truncate max-w-[170px]" title={vendor.email}>
                              <Mail className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                              <a href={`mailto:${vendor.email}`} className="hover:underline truncate">
                                {vendor.email}
                              </a>
                            </div>
                          )}
                        </div>
                      </TableCell>

                      {/* GST No & Credit Limit */}
                      <TableCell>
                        <div className="space-y-1 text-xs">
                          <div className="font-mono text-muted-foreground flex items-center gap-1">
                            <span className="font-semibold text-[11px] text-foreground">GST:</span>
                            <span className="truncate max-w-[130px]" title={vendor.gst_no || "N/A"}>
                              {vendor.gst_no || <span className="italic text-muted-foreground/60">Not provided</span>}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            Credit: ₹{Number(vendor.credit_limit || 0).toLocaleString("en-IN")}
                          </div>
                        </div>
                      </TableCell>

                      {/* Payment Terms */}
                      <TableCell>
                        {renderPaymentTermBadge(vendor.payment_terms)}
                      </TableCell>

                      {/* Bank Details */}
                      <TableCell>
                        <div className="text-xs space-y-1">
                          <div className="font-medium text-foreground flex items-center gap-1 truncate max-w-[200px]" title={vendor.bank_name || ""}>
                            <Landmark className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                            <span>{vendor.bank_name || <span className="italic text-muted-foreground/60">No bank specified</span>}</span>
                          </div>
                          {vendor.account_number && (
                            <div className="flex items-center gap-1.5 font-mono text-muted-foreground text-[11px]">
                              <span>A/C: {vendor.account_number}</span>
                              <button
                                onClick={() => handleCopyText(vendor.account_number!, `ac-${vendor.id}`)}
                                className="text-muted-foreground hover:text-foreground"
                                title="Copy Account Number"
                              >
                                {copiedKey === `ac-${vendor.id}` ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                          )}
                          {vendor.ifsc_code && (
                            <div className="text-[11px] font-mono text-muted-foreground/80">
                              IFSC: {vendor.ifsc_code} {vendor.branch ? `(${vendor.branch})` : ""}
                            </div>
                          )}
                        </div>
                      </TableCell>

                      {/* Status */}
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            vendor.status === "Active"
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-xs px-2 py-0.5"
                              : "bg-muted text-muted-foreground border-border text-xs px-2 py-0.5"
                          }
                        >
                          {vendor.status}
                        </Badge>
                      </TableCell>

                      {/* Actions */}
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            onClick={() => handleOpenView(vendor)}
                            title="View Full Details"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                            onClick={() => handleOpenEdit(vendor)}
                            title="Edit Existing Vendor"
                          >
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                            onClick={() => {
                              if (confirm(`Are you sure you want to delete vendor "${vendor.company_name}" (${vendor.vendor_id})?`)) {
                                deleteMutation.mutate(vendor);
                              }
                            }}
                            title="Delete Vendor"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          {/* Footer count indicator */}
          <div className="px-6 py-3 border-t border-border/60 bg-muted/20 flex items-center justify-between text-xs text-muted-foreground">
            <div>
              Showing <span className="font-semibold text-foreground">{filteredVendors.length}</span> of{" "}
              <span className="font-semibold text-foreground">{vendors.length}</span> registered vendors from database
            </div>
            <div>PostgreSQL · Precast Procurement Master</div>
          </div>
        </Card>
      </div>

      {/* 5. Upcoming Vendor Entry / Edit Modal Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              <Building2 className="h-5 w-5 text-primary" />
              <span>{editingVendorId ? "Edit Existing Vendor" : "Upcoming Vendor Entry"}</span>
            </DialogTitle>
            <DialogDescription>
              {editingVendorId
                ? "Update vendor commercial particulars, payment terms, and banking profiles directly in the database."
                : "Register an upcoming or prospective vendor with mandatory banking, GST, and credit limits directly into the database."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveVendor} className="space-y-6 pt-2">
            {/* Section A: Vendor Identity & Entity Type */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-primary uppercase tracking-wider border-b border-border/60 pb-1.5 flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5" />
                <span>1. Vendor Identity & Type</span>
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Vendor ID */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Vendor ID <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    required
                    placeholder="e.g. VND-0001"
                    value={formData.vendor_id}
                    onChange={(e) => setFormData({ ...formData, vendor_id: e.target.value })}
                    className="font-mono text-xs uppercase"
                  />
                  <p className="text-[11px] text-muted-foreground">Unique code for procurement</p>
                </div>

                {/* Vendor Contact Name */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Vendor Contact Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    required
                    placeholder="e.g. Rajesh Sharma"
                    value={formData.vendor_name}
                    onChange={(e) => setFormData({ ...formData, vendor_name: e.target.value })}
                    className="text-xs"
                  />
                </div>

                {/* Company Name */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Company / Entity Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    required
                    placeholder="e.g. Ultratech Cement Ltd"
                    value={formData.company_name}
                    onChange={(e) => setFormData({ ...formData, company_name: e.target.value })}
                    className="text-xs"
                  />
                </div>
              </div>

              {/* Type Selection (Default Business, Individual) & Status */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                <div className="space-y-2 bg-muted/40 p-3 rounded-lg border border-border/50">
                  <Label className="text-xs font-semibold">
                    Entity Type (Default: Business) <span className="text-red-500">*</span>
                  </Label>
                  <RadioGroup
                    value={formData.vendor_type}
                    onValueChange={(val: VendorType) => setFormData({ ...formData, vendor_type: val })}
                    className="flex items-center gap-6"
                  >
                    <div className="flex items-center space-x-2 cursor-pointer">
                      <RadioGroupItem value="Business" id="type-business" />
                      <Label htmlFor="type-business" className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
                        <Building2 className="h-3.5 w-3.5 text-blue-600" />
                        <span>Business (Company / Firm)</span>
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2 cursor-pointer">
                      <RadioGroupItem value="Individual" id="type-individual" />
                      <Label htmlFor="type-individual" className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-purple-600" />
                        <span>Individual (Proprietor)</span>
                      </Label>
                    </div>
                  </RadioGroup>
                </div>

                <div className="space-y-1.5 bg-muted/40 p-3 rounded-lg border border-border/50">
                  <Label className="text-xs font-semibold">Vendor Status</Label>
                  <Select
                    value={formData.status}
                    onValueChange={(val: VendorStatus) => setFormData({ ...formData, status: val })}
                  >
                    <SelectTrigger className="h-8 text-xs bg-background">
                      <SelectValue placeholder="Select Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Active">Active (Approved for PO)</SelectItem>
                      <SelectItem value="Inactive">Inactive (On Hold)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* Section B: Contact & Address */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-primary uppercase tracking-wider border-b border-border/60 pb-1.5 flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5" />
                <span>2. Contact & Address Details</span>
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Mobile Number <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    required
                    placeholder="e.g. 9845012345"
                    value={formData.mobile}
                    onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                    className="text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Email Address</Label>
                  <Input
                    type="email"
                    placeholder="e.g. orders@company.com"
                    value={formData.email || ""}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Address / Plant Location</Label>
                <Textarea
                  placeholder="Street address, industrial estate, plot/survey number"
                  value={formData.address || ""}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  rows={2}
                  className="text-xs resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">City</Label>
                  <Input
                    placeholder="e.g. Bangalore"
                    value={formData.city || ""}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">State</Label>
                  <Input
                    placeholder="e.g. Karnataka"
                    value={formData.state || ""}
                    onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Pincode</Label>
                  <Input
                    placeholder="e.g. 560058"
                    value={formData.pincode || ""}
                    onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                    className="text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Section C: Commercial & Payment Terms */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-primary uppercase tracking-wider border-b border-border/60 pb-1.5 flex items-center gap-1.5">
                <Receipt className="h-3.5 w-3.5" />
                <span>3. Commercial, Tax & Payment Terms</span>
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* GST No */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">GST Number</Label>
                  <Input
                    placeholder="e.g. 29AAACU4225K1ZQ"
                    value={formData.gst_no || ""}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      const panCandidate = val.length >= 12 ? val.substring(2, 12) : formData.pan_no;
                      setFormData({ ...formData, gst_no: val, pan_no: panCandidate });
                    }}
                    maxLength={15}
                    className="text-xs font-mono uppercase"
                  />
                  <p className="text-[11px] text-muted-foreground">15-digit GSTIN</p>
                </div>

                {/* Credit Limit */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Credit Limit (₹ INR)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="1000"
                    placeholder="e.g. 500000"
                    value={formData.credit_limit || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, credit_limit: Number(e.target.value) || 0 })
                    }
                    className="text-xs font-mono"
                  />
                  <p className="text-[11px] text-muted-foreground">Maximum credit allowable</p>
                </div>

                {/* Payment Terms (5 Specific Options) */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Payment Terms <span className="text-red-500">*</span>
                  </Label>
                  <Select
                    value={formData.payment_terms}
                    onValueChange={(val: PaymentTerm) => setFormData({ ...formData, payment_terms: val })}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select Payment Terms" />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_TERMS_OPTIONS.map((term) => (
                        <SelectItem key={term} value={term} className="text-xs">
                          {term}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">Billing settlement schedule</p>
                </div>
              </div>
            </div>

            {/* Section D: Bank Details */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-primary uppercase tracking-wider border-b border-border/60 pb-1.5 flex items-center gap-1.5">
                <Landmark className="h-3.5 w-3.5" />
                <span>4. Bank Details</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Bank Name</Label>
                  <Input
                    placeholder="e.g. HDFC Bank / State Bank of India"
                    value={formData.bank_name || ""}
                    onChange={(e) => setFormData({ ...formData, bank_name: e.target.value })}
                    className="text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Account Number</Label>
                  <Input
                    placeholder="e.g. 50200012345678"
                    value={formData.account_number || ""}
                    onChange={(e) => setFormData({ ...formData, account_number: e.target.value })}
                    className="text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">IFSC Code</Label>
                  <Input
                    placeholder="e.g. HDFC0000053"
                    value={formData.ifsc_code || ""}
                    onChange={(e) => setFormData({ ...formData, ifsc_code: e.target.value.toUpperCase() })}
                    maxLength={11}
                    className="text-xs font-mono uppercase"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Branch Name</Label>
                  <Input
                    placeholder="e.g. Peenya Industrial Area Branch"
                    value={formData.branch || ""}
                    onChange={(e) => setFormData({ ...formData, branch: e.target.value })}
                    className="text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Section E: Remarks */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Commercial Remarks / Scope</Label>
              <Input
                placeholder="e.g. Primary aggregate and M-Sand supplier for Hollow Core Slab bed"
                value={formData.remarks || ""}
                onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                className="text-xs"
              />
            </div>

            <DialogFooter className="pt-2 border-t border-border gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={createMutation.isPending || updateMutation.isPending}
                className="bg-primary text-primary-foreground"
              >
                {createMutation.isPending || updateMutation.isPending
                  ? "Saving to Database..."
                  : editingVendorId
                  ? "Update in Database"
                  : "Save to Database"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 6. Quick View Dialog */}
      <Dialog open={isViewOpen} onOpenChange={setIsViewOpen}>
        <DialogContent className="max-w-xl">
          {selectedVendorForView && (
            <div className="space-y-5">
              <DialogHeader>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="font-mono text-xs">
                    {selectedVendorForView.vendor_id}
                  </Badge>
                  <div className="flex items-center gap-2">
                    {selectedVendorForView.vendor_type === "Individual" ? (
                      <Badge variant="secondary" className="gap-1 text-xs bg-purple-500/10 text-purple-700 border-purple-500/20">
                        <User className="h-3 w-3" />
                        <span>Individual</span>
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="gap-1 text-xs bg-blue-500/10 text-blue-700 border-blue-500/20">
                        <Building2 className="h-3 w-3" />
                        <span>Business</span>
                      </Badge>
                    )}
                    <Badge
                      variant="outline"
                      className={
                        selectedVendorForView.status === "Active"
                          ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-xs"
                          : "bg-muted text-muted-foreground text-xs"
                      }
                    >
                      {selectedVendorForView.status}
                    </Badge>
                  </div>
                </div>
                <DialogTitle className="text-xl font-bold mt-2">
                  {selectedVendorForView.company_name}
                </DialogTitle>
                <DialogDescription className="text-sm">
                  Contact Person: <span className="font-medium text-foreground">{selectedVendorForView.vendor_name}</span>
                </DialogDescription>
              </DialogHeader>

              {/* Grid Information */}
              <div className="grid grid-cols-2 gap-4 text-xs bg-muted/30 p-4 rounded-xl border border-border/60">
                <div>
                  <span className="text-muted-foreground block text-[11px] uppercase tracking-wider">Mobile</span>
                  <div className="font-mono font-medium text-foreground mt-0.5">
                    {selectedVendorForView.mobile}
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px] uppercase tracking-wider">Email</span>
                  <div className="font-medium text-foreground mt-0.5 truncate">
                    {selectedVendorForView.email || "—"}
                  </div>
                </div>

                <div>
                  <span className="text-muted-foreground block text-[11px] uppercase tracking-wider">GST No</span>
                  <div className="font-mono font-medium text-foreground mt-0.5 flex items-center gap-1.5">
                    <span>{selectedVendorForView.gst_no || "—"}</span>
                    {selectedVendorForView.gst_no && (
                      <button
                        onClick={() => handleCopyText(selectedVendorForView.gst_no!, "view-gst")}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        {copiedKey === "view-gst" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px] uppercase tracking-wider">Credit Limit</span>
                  <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    ₹{Number(selectedVendorForView.credit_limit || 0).toLocaleString("en-IN")}
                  </div>
                </div>

                <div className="col-span-2">
                  <span className="text-muted-foreground block text-[11px] uppercase tracking-wider mb-1">
                    Payment Terms
                  </span>
                  <div>{renderPaymentTermBadge(selectedVendorForView.payment_terms)}</div>
                </div>

                <div className="col-span-2">
                  <span className="text-muted-foreground block text-[11px] uppercase tracking-wider">Plant / Office Address</span>
                  <div className="font-medium text-foreground mt-0.5">
                    {selectedVendorForView.address || "—"}
                    {selectedVendorForView.city && `, ${selectedVendorForView.city}`}
                    {selectedVendorForView.state && `, ${selectedVendorForView.state}`}
                    {selectedVendorForView.pincode && ` - ${selectedVendorForView.pincode}`}
                  </div>
                </div>
              </div>

              {/* Bank Details Card */}
              <div className="p-4 rounded-xl border border-border bg-card space-y-2.5">
                <div className="flex items-center gap-1.5 font-bold text-xs text-primary uppercase tracking-wider">
                  <Landmark className="h-3.5 w-3.5" />
                  <span>Bank & Remittance Details</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-muted-foreground text-[11px]">Bank Name</span>
                    <div className="font-medium text-foreground">{selectedVendorForView.bank_name || "—"}</div>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-[11px]">Branch</span>
                    <div className="font-medium text-foreground">{selectedVendorForView.branch || "—"}</div>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-[11px]">Account Number</span>
                    <div className="font-mono font-medium text-foreground flex items-center gap-1.5">
                      <span>{selectedVendorForView.account_number || "—"}</span>
                      {selectedVendorForView.account_number && (
                        <button
                          onClick={() => handleCopyText(selectedVendorForView.account_number!, "view-ac")}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          {copiedKey === "view-ac" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-[11px]">IFSC Code</span>
                    <div className="font-mono font-medium text-foreground flex items-center gap-1.5">
                      <span>{selectedVendorForView.ifsc_code || "—"}</span>
                      {selectedVendorForView.ifsc_code && (
                        <button
                          onClick={() => handleCopyText(selectedVendorForView.ifsc_code!, "view-ifsc")}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          {copiedKey === "view-ifsc" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {selectedVendorForView.remarks && (
                <div className="text-xs text-muted-foreground bg-muted/20 p-3 rounded-lg border border-border/40">
                  <span className="font-semibold text-foreground">Remarks: </span>
                  {selectedVendorForView.remarks}
                </div>
              )}

              <DialogFooter className="gap-2">
                <Button variant="outline" size="sm" onClick={() => setIsViewOpen(false)}>
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setIsViewOpen(false);
                    handleOpenEdit(selectedVendorForView);
                  }}
                  className="gap-1.5"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  <span>Edit Vendor</span>
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
