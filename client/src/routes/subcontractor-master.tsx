import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { cn } from "@/lib/utils";
import {
  Plus, Search, Edit2, Trash2, Save, RotateCcw, ArrowLeft,
  Upload, Eye, Download, Trash, FileText, CheckCircle2, AlertCircle, BarChart3, TrendingUp, CalendarDays, Activity, ChevronDown, ChevronRight
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/subcontractor-master")({
  head: () => ({ meta: [{ title: "Subcontractor Master · Precast ERP" }] }),
  component: SubcontractorMasterPage,
});

type DocumentRow = {
  id: string;
  name: string;
  type: string;
  date: string;
};

type Subcontractor = {
  id: string;
  code: string;
  companyName: string;
  contractorName: string;
  contactPerson: string;
  mobile: string;
  alternateMobile: string;
  email: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  status: "Active" | "Inactive";
  gst: string;
  pan: string;
  msme: string;
  labourLicense: string;
  licenseExpiry: string;
  contractNo: string;
  contractStart: string;
  contractEnd: string;
  contractType: string;
  billingMethod: string;
  paymentTerms: string;
  currency: string;
  workScope: string[];
  totalLabour: string;
  skilledLabour: string;
  semiSkilledLabour: string;
  helpers: string;
  labourAvailability: boolean;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  confirmAccountNumber: string;
  ifsc: string;
  branchName: string;
  upiId: string;
  defaultLabourRate: string;
  tdsApplicable: boolean;
  gstApplicable: boolean;
  bonusPercent: string;
  penaltyPercent: string;
  remarks: string;
  documents: DocumentRow[];
  resourceType: string;
};

export const initialSubcontractors: Subcontractor[] = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    code: "SC-001",
    companyName: "Ravi Kumar Contractors",
    contractorName: "Ravi Kumar",
    contactPerson: "Ravi Kumar",
    mobile: "9876543210",
    alternateMobile: "9876543211",
    email: "ravi@kumarcontractors.com",
    address: "12, Coimbatore Industrial Area",
    city: "Coimbatore",
    state: "Tamil Nadu",
    pincode: "641001",
    status: "Active",
    gst: "33AAAAA1111A1Z1",
    pan: "AAAAA1111A",
    msme: "UDYAM-TN-03-0001234",
    labourLicense: "LIC/2024/0089",
    licenseExpiry: "2026-12-31",
    contractNo: "CON-9872",
    contractStart: "2024-01-01",
    contractEnd: "2025-12-31",
    contractType: "Labour Contract",
    billingMethod: "Per Cubic Meter (m³)",
    paymentTerms: "Monthly",
    currency: "INR",
    workScope: ["Concrete Casting", "Shuttering", "Finishing"],
    totalLabour: "12",
    skilledLabour: "4",
    semiSkilledLabour: "4",
    helpers: "4",
    labourAvailability: true,
    bankName: "State Bank of India",
    accountHolder: "Ravi Kumar Contractors",
    accountNumber: "12345678901",
    confirmAccountNumber: "12345678901",
    ifsc: "SBIN0001234",
    branchName: "Coimbatore Main Branch",
    upiId: "ravi@upi",
    defaultLabourRate: "620",
    tdsApplicable: true,
    gstApplicable: true,
    bonusPercent: "5",
    penaltyPercent: "2",
    remarks: "Reliable subcontractor for high-volume slab moulding.",
    documents: [
      { id: "doc-1", name: "gst_certificate.pdf", type: "GST Certificate", date: "2024-01-05" },
      { id: "doc-2", name: "pan_card.pdf", type: "PAN Card", date: "2024-01-05" }
    ],
    resourceType: "LABOUR"
  },
  {
    id: "22222222-2222-2222-2222-222222222222",
    code: "SC-002",
    companyName: "KSK Labour Works",
    contractorName: "K. Selvakumar",
    contactPerson: "K. Selvakumar",
    mobile: "9123456789",
    alternateMobile: "",
    email: "ksk@labourworks.in",
    address: "45, Bypass Road, Sricity",
    city: "Tada",
    state: "Andhra Pradesh",
    pincode: "524401",
    status: "Active",
    gst: "37BBBBB2222B2Z2",
    pan: "BBBBB2222B",
    msme: "",
    labourLicense: "LIC/2024/0112",
    licenseExpiry: "2026-06-30",
    contractNo: "CON-4451",
    contractStart: "2024-03-01",
    contractEnd: "2025-12-31",
    contractType: "Piece Rate Contract",
    billingMethod: "Per Element",
    paymentTerms: "Weekly",
    currency: "INR",
    workScope: ["Reinforcement", "Loading", "Material Handling"],
    totalLabour: "9",
    skilledLabour: "3",
    semiSkilledLabour: "3",
    helpers: "3",
    labourAvailability: true,
    bankName: "HDFC Bank",
    accountHolder: "KSK Labour Works",
    accountNumber: "987654321098",
    confirmAccountNumber: "987654321098",
    ifsc: "HDFC0000451",
    branchName: "Sricity Branch",
    upiId: "ksk@hdfc",
    defaultLabourRate: "550",
    tdsApplicable: true,
    gstApplicable: false,
    bonusPercent: "0",
    penaltyPercent: "5",
    remarks: "Specializes in steel rebar tying and stacking.",
    documents: [
      { id: "doc-3", name: "labour_license.pdf", type: "Labour License", date: "2024-03-02" }
    ],
    resourceType: "LABOUR"
  }
];

const CONTRACT_TYPES = ["Labour Contract", "Material + Labour", "Piece Rate Contract", "Annual Contract", "Machinery/Equipment Rental"];
const BILLING_METHODS = ["Per Element", "Per Cubic Meter (m³)", "Per Ton", "Per Square Meter", "Lump Sum"];
const PAYMENT_TERMS = ["Weekly", "Bi-Weekly", "Monthly", "On Bill Approval"];
const WORK_SCOPE_OPTIONS = [
  "Reinforcement", "Shuttering", "Concrete Casting", "Finishing",
  "Demoulding", "Loading", "Erection", "Repair Work", "Material Handling", "Yard Operations"
];
const DOCUMENT_TYPES = [
  "GST Certificate", "PAN Card", "Labour License", "Cancelled Cheque",
  "Agreement Copy", "Insurance Documents", "Other Attachments"
];

const mapDbSubcontractor = (d: any) => ({
  id: d.id,
  code: d.code,
  companyName: d.company_name,
  contractorName: d.contractor_name || "",
  contactPerson: d.contact_person || "",
  mobile: d.mobile || "",
  alternateMobile: d.alternate_mobile || "",
  email: d.email || "",
  address: d.address || "",
  city: d.city || "",
  state: d.state || "",
  pincode: d.pincode || "",
  status: d.status || "Active",
  resourceType: d.resource_type || "UNCLASSIFIED",
  gst: d.gst || "",
  pan: d.pan || "",
  msme: d.msme || "",
  labourLicense: d.labour_license || "",
  licenseExpiry: d.license_expiry || "",
  contractNo: d.contract_no || "",
  contractStart: d.contract_start || "",
  contractEnd: d.contract_end || "",
  contractType: d.contract_type || "",
  billingMethod: d.billing_method || "",
  paymentTerms: d.payment_terms || "",
  currency: d.currency || "INR",
  workScope: d.work_scope || [],
  totalLabour: d.total_labour?.toString() || "",
  skilledLabour: d.skilled_labour?.toString() || "",
  semiSkilledLabour: d.semi_skilled_labour?.toString() || "",
  helpers: d.helpers?.toString() || "",
  labourAvailability: d.labour_availability ?? true,
  bankName: d.bank_name || "",
  accountHolder: d.account_holder || "",
  accountNumber: d.account_number || "",
  confirmAccountNumber: d.account_number || "",
  ifsc: d.ifsc || "",
  branchName: d.branch_name || "",
  upiId: d.upi_id || "",
  defaultLabourRate: d.default_labour_rate?.toString() || "",
  tdsApplicable: d.tds_applicable ?? true,
  gstApplicable: d.gst_applicable ?? true,
  bonusPercent: d.bonus_percent?.toString() || "",
  penaltyPercent: d.penalty_percent?.toString() || "",
  remarks: d.remarks || "",
  documents: d.documents || []
});

function SubcontractorMasterPage() {
  const queryClient = useQueryClient();

  const { data: list = [] } = useQuery({
    queryKey: ["subcontractor_master"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any).from("subcontractor_master").select("*").order("created_at", { ascending: true });
        if (error) {
          console.error("Error fetching subcontractor list:", error);
          return initialSubcontractors;
        }
        if (!data || data.length === 0) {
          console.log("Seeding subcontractor_master table with initial subcontractors...");
          const dbPayloads = initialSubcontractors.map(s => ({
            id: s.id,
            code: s.code,
            company_name: s.companyName,
            contractor_name: s.contractorName,
            contact_person: s.contactPerson,
            mobile: s.mobile,
            alternate_mobile: s.alternateMobile,
            email: s.email,
            address: s.address,
            city: s.city,
            state: s.state,
            pincode: s.pincode,
            status: s.status,
            gst: s.gst,
            pan: s.pan,
            msme: s.msme,
            labour_license: s.labourLicense,
            license_expiry: s.licenseExpiry ? new Date(s.licenseExpiry).toISOString().split('T')[0] : null,
            contract_no: s.contractNo,
            contract_start: s.contractStart ? new Date(s.contractStart).toISOString().split('T')[0] : null,
            contract_end: s.contractEnd ? new Date(s.contractEnd).toISOString().split('T')[0] : null,
            contract_type: s.contractType,
            billing_method: s.billingMethod,
            payment_terms: s.paymentTerms,
            currency: s.currency,
            work_scope: s.workScope,
            total_labour: Number(s.totalLabour) || 0,
            skilled_labour: Number(s.skilledLabour) || 0,
            semi_skilled_labour: Number(s.semiSkilledLabour) || 0,
            helpers: Number(s.helpers) || 0,
            labour_availability: s.labourAvailability,
            bank_name: s.bankName,
            account_holder: s.accountHolder,
            account_number: s.accountNumber,
            ifsc: s.ifsc,
            branch_name: s.branchName,
            upi_id: s.upiId,
            default_labour_rate: Number(s.defaultLabourRate) || 0,
            tds_applicable: s.tdsApplicable,
            gst_applicable: s.gstApplicable,
            bonus_percent: Number(s.bonusPercent) || 0,
            penalty_percent: Number(s.penaltyPercent) || 0,
            remarks: s.remarks,
            concrete_rate_per_m3: 350,
            steel_rate_per_kg: 5
          }));
          const { error: seedError } = await (supabase as any).from("subcontractor_master").insert(dbPayloads);
          if (seedError) {
            console.error("Failed to seed subcontractor_master:", seedError);
            return initialSubcontractors;
          }
          const { data: refetched } = await (supabase as any).from("subcontractor_master").select("*").order("created_at", { ascending: true });
          if (refetched && refetched.length > 0) return refetched.map(mapDbSubcontractor);
          return initialSubcontractors;
        }
        return data.map(mapDbSubcontractor);
      } catch (err) {
        console.error("Query exception in subcontractor queryFn:", err);
        return initialSubcontractors;
      }
    }
  });

  const [view, setView] = useState<"list" | "form" | "analytics">("list");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [analyticsId, setAnalyticsId] = useState<string | null>(null);

  // Form Fields State
  const [code, setCode] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [contractorName, setContractorName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [mobile, setMobile] = useState("");
  const [alternateMobile, setAlternateMobile] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [pincode, setPincode] = useState("");
  const [status, setStatus] = useState<"Active" | "Inactive">("Active");

  const [gst, setGst] = useState("");
  const [pan, setPan] = useState("");
  const [msme, setMsme] = useState("");
  const [labourLicense, setLabourLicense] = useState("");
  const [licenseExpiry, setLicenseExpiry] = useState("");

  const [contractNo, setContractNo] = useState("");
  const [contractStart, setContractStart] = useState("");
  const [contractEnd, setContractEnd] = useState("");
  const [contractType, setContractType] = useState("");
  const [billingMethod, setBillingMethod] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");

  const [workScope, setWorkScope] = useState<string[]>([]);

  const [totalLabour, setTotalLabour] = useState("");
  const [skilledLabour, setSkilledLabour] = useState("");
  const [semiSkilledLabour, setSemiSkilledLabour] = useState("");
  const [helpers, setHelpers] = useState("");
  const [labourAvailability, setLabourAvailability] = useState(true);

  const [bankName, setBankName] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [confirmAccountNumber, setConfirmAccountNumber] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [branchName, setBranchName] = useState("");
  const [upiId, setUpiId] = useState("");

  const [defaultLabourRate, setDefaultLabourRate] = useState("");
  const [tdsApplicable, setTdsApplicable] = useState(true);
  const [gstApplicable, setGSTApplicable] = useState(true);
  const [bonusPercent, setBonusPercent] = useState("");
  const [penaltyPercent, setPenaltyPercent] = useState("");
  const [remarks, setRemarks] = useState("");
  const [documents, setDocuments] = useState<DocumentRow[]>([]);

  // Machinery Configuration State
  const { data: dbMachinery = [], refetch: refetchMachinery } = useQuery({
    queryKey: ["contractor_machinery", editingId],
    queryFn: async () => {
      if (!editingId) return [];
      const { data, error } = await (supabase as any).from("site_daily_machinery").select("*").eq("supplier_id", editingId).order("machinery_type");
      if (error) { console.error("Error fetching machinery:", error); return []; }
      return data || [];
    },
    enabled: !!editingId
  });
  const [newMachinery, setNewMachinery] = useState({ type: "", monthlyRate: "", billingType: "days", unitsPerMonth: "30" });
  const [pendingMachinery, setPendingMachinery] = useState<any[]>([]);

  // Document Upload Local State
  const [uploadDocType, setUploadDocType] = useState("GST Certificate");
  const [uploadFileName, setUploadFileName] = useState("");

  // Search & Filter List States
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterResourceType, setFilterResourceType] = useState("all");

  // Form Validation Errors State
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [expandedProject, setExpandedProject] = useState<string | null>(null);

  // Analytics Queries
  const { data: castingLogs = [] } = useQuery({
    queryKey: ["analytics_casting", analyticsId],
    queryFn: async () => {
      if (!analyticsId) return [];
      const { data, error } = await (supabase as any)
        .from("daily_progress_reports")
        .select("*")
        .eq("subcontractor_id", analyticsId)
        .order("work_date", { ascending: false });
      if (error) console.error("Error fetching casting logs:", error);
      console.log("[Analytics] DPR logs fetched:", data?.length, "Sample:", data?.[0]);
      return data || [];
    },
    enabled: !!analyticsId && view === "analytics"
  });

  const { data: machineryLogs = [] } = useQuery({
    queryKey: ["analytics_machinery", analyticsId],
    queryFn: async () => {
      if (!analyticsId) return [];
      const { data, error } = await (supabase as any)
        .from("site_daily_machinery_logs")
        .select("*, machinery:site_daily_machinery(machinery_type)")
        .eq("machinery_supplier_id", analyticsId)
        .order("date", { ascending: false });
      if (error) console.error("Error fetching machinery logs:", error);
      return data || [];
    },
    enabled: !!analyticsId && view === "analytics"
  });

  const filteredSubcontractors = useMemo(() => {
    return list.filter((s: any) => {
      const matchSearch = String(s.companyName || s.company_name || "").toLowerCase().includes(search.toLowerCase()) ||
        String(s.contractorName || s.contractor_name || "").toLowerCase().includes(search.toLowerCase()) ||
        String(s.code || "").toLowerCase().includes(search.toLowerCase());
      const matchStatus = filterStatus === "all" || s.status === filterStatus;
      const matchResource = filterResourceType === "all" || s.resourceType === filterResourceType;
      return matchSearch && matchStatus && matchResource;
    });
  }, [list, search, filterStatus, filterResourceType]);

  const { data: poRates = [] } = useQuery({
    queryKey: ["analytics_po_rates", analyticsId],
    queryFn: async () => {
      if (!analyticsId) return [];
      const { data, error } = await (supabase as any)
        .from("work_orders")
        .select(`
          id, valid_from, valid_to, status, wo_type,
          project:project_master(project_code),
          lines:work_order_lines(work_type_name, uom, rate)
        `)
        .eq("contractor_id", analyticsId);
      
      if (error) {
        console.error("Error fetching PO rates:", error);
        return [];
      }
      console.log("[Analytics] PO Rates fetched:", data?.length, data);
      return data || [];
    },
    enabled: !!analyticsId && view === "analytics"
  });

  const analyticsData = useMemo(() => {
    if (!analyticsId) return { kpis: { total: 0, mould: 0, steel: 0, concrete: 0 }, projects: [], unresolved: [] };
    
    const projectsMap: Record<string, any> = {};
    const unresolved: any[] = [];
    
    castingLogs.forEach((log: any) => {
      const workDate = new Date(log.work_date).getTime();
      const projectCode = log.project_code || "Unknown Project";
      let stage = log.stage;
      if (!stage) {
        if (log.activity_type === "Mould_Prep") stage = "MOULD";
        else if (log.activity_type === "Steel_Tied") stage = "STEEL";
        else if (log.activity_type === "Casted") stage = "CONCRETE";
        else stage = "UNCLASSIFIED";
      }
      
      // Debug log for first DPR entry
      if (castingLogs.indexOf(log) === 0) {
        console.log("[Analytics] First DPR:", { projectCode, stage, workDate: log.work_date });
        console.log("[Analytics] PO list:", poRates.map((po: any) => ({
          id: po.id, project: po.project, valid_from: po.valid_from, valid_to: po.valid_to, lines: po.lines?.length
        })));
      }

      const activePo = poRates.find((po: any) => {
        const fromDate = po.valid_from ? new Date(po.valid_from).getTime() : 0;
        const toDate = po.valid_to ? new Date(po.valid_to).getTime() : Infinity;
        const matchesProject = po.project && po.project.project_code === projectCode;
        return matchesProject && workDate >= fromDate && workDate <= toDate;
      });
      
      let matchedRate = 0;
      let matchedUom = log.unit || "Nos";
      
      if (activePo) {
        // Try matching by stage field, then by work_type_name keywords
        const line = activePo.lines.find((l: any) => {
          if (l.stage && l.stage === stage) return true;
          const name = (l.work_type_name || "").toLowerCase();
          if (stage === "MOULD" && (name.includes("mould") || name.includes("mold"))) return true;
          if (stage === "STEEL" && (name.includes("steel") || name.includes("rebar") || name.includes("reinforce"))) return true;
          if (stage === "CONCRETE" && (name.includes("concrete") || name.includes("casting") || name.includes("cast"))) return true;
          return false;
        });
        if (line) {
          matchedRate = Number(line.rate);
          matchedUom = line.uom || log.unit || "Nos";
        }
      }
      
      const amount = Number(log.quantity) * matchedRate;
      
      if (!projectsMap[projectCode]) {
        projectsMap[projectCode] = {
          projectCode,
          mouldQty: 0, steelQty: 0, concreteQty: 0,
          mouldCost: 0, steelCost: 0, concreteCost: 0, nonStandardCost: 0,
          totalBill: 0,
          details: []
        };
      }
      
      const p = projectsMap[projectCode];
      
      if (stage === "MOULD") {
        p.mouldQty += Number(log.quantity);
        p.mouldCost += amount;
      } else if (stage === "STEEL") {
        p.steelQty += Number(log.quantity);
        p.steelCost += amount;
      } else if (stage === "CONCRETE") {
        p.concreteQty += Number(log.quantity);
        p.concreteCost += amount;
      } else {
        p.nonStandardCost += amount;
      }
      p.totalBill += amount;
      
      p.details.push({
        id: log.id,
        elementId: log.element_id,
        activity: log.activity_type || stage,
        quantity: Number(log.quantity),
        unit: matchedUom,
        rate: matchedRate,
        cost: amount
      });
    });
    
    let kpis = { total: 0, mould: 0, steel: 0, concrete: 0 };
    const projects = Object.values(projectsMap).map((p: any) => {
      kpis.total += p.totalBill;
      kpis.mould += p.mouldCost;
      kpis.steel += p.steelCost;
      kpis.concrete += p.concreteCost;
      return p;
    });
    
    return { kpis, projects, unresolved };
  }, [castingLogs, poRates, analyticsId]);

  const generateCodes = () => {
    const nextCodeNum = list.length + 1;
    setCode(`SC-${String(nextCodeNum).padStart(3, "0")}`);

    const randomContractNum = Math.floor(1000 + Math.random() * 9000);
    setContractNo(`CON-${randomContractNum}`);
  };

  const handleReset = () => {
    setCompanyName("");
    setContractorName("");
    setContactPerson("");
    setMobile("");
    setAlternateMobile("");
    setEmail("");
    setAddress("");
    setCity("");
    setState("");
    setPincode("");
    setStatus("Active");
    setGst("");
    setPan("");
    setMsme("");
    setLabourLicense("");
    setLicenseExpiry("");
    setContractStart("");
    setContractEnd("");
    setContractType("");
    setBillingMethod("");
    setPaymentTerms("");
    setWorkScope([]);
    setTotalLabour("");
    setSkilledLabour("");
    setSemiSkilledLabour("");
    setHelpers("");
    setLabourAvailability(true);
    setBankName("");
    setAccountHolder("");
    setAccountNumber("");
    setConfirmAccountNumber("");
    setIfsc("");
    setBranchName("");
    setUpiId("");
    setDefaultLabourRate("");
    setTdsApplicable(true);
    setGSTApplicable(true);
    setBonusPercent("");
    setPenaltyPercent("");
    setRemarks("");
    setDocuments([]);
    setPendingMachinery([]);
    setErrors({});
  };

  const handleNew = () => {
    handleReset();
    setEditingId(null);
    generateCodes();
    setView("form");
  };

  const handleEdit = (s: Subcontractor) => {
    setErrors({});
    setEditingId(s.id);
    setCode(s.code);
    setCompanyName(s.companyName);
    setContractorName(s.contractorName);
    setContactPerson(s.contactPerson);
    setMobile(s.mobile);
    setAlternateMobile(s.alternateMobile || "");
    setEmail(s.email || "");
    setAddress(s.address || "");
    setCity(s.city || "");
    setState(s.state || "");
    setPincode(s.pincode || "");
    setStatus(s.status);
    setGst(s.gst || "");
    setPan(s.pan || "");
    setMsme(s.msme || "");
    setLabourLicense(s.labourLicense || "");
    setLicenseExpiry(s.licenseExpiry || "");
    setContractNo(s.contractNo);
    setContractStart(s.contractStart || "");
    setContractEnd(s.contractEnd || "");
    setContractType(s.contractType || "");
    setBillingMethod(s.billingMethod || "");
    setPaymentTerms(s.paymentTerms || "");
    setWorkScope(s.workScope || []);
    setTotalLabour(s.totalLabour || "");
    setSkilledLabour(s.skilledLabour || "");
    setSemiSkilledLabour(s.semiSkilledLabour || "");
    setHelpers(s.helpers || "");
    setLabourAvailability(s.labourAvailability);
    setBankName(s.bankName || "");
    setAccountHolder(s.accountHolder || "");
    setAccountNumber(s.accountNumber || "");
    setConfirmAccountNumber(s.confirmAccountNumber || "");
    setIfsc(s.ifsc || "");
    setBranchName(s.branchName || "");
    setUpiId(s.upiId || "");
    setDefaultLabourRate(s.defaultLabourRate || "");
    setTdsApplicable(s.tdsApplicable);
    setGSTApplicable(s.gstApplicable);
    setBonusPercent(s.bonusPercent || "");
    setPenaltyPercent(s.penaltyPercent || "");
    setRemarks(s.remarks || "");
    setDocuments(s.documents || []);
    setView("form");
  };

  const handleDelete = async (id: string) => {
    if (confirm("Are you sure you want to delete this subcontractor?")) {
      const { error } = await (supabase as any).from("subcontractor_master").delete().eq("id", id);
      if (error) {
        toast.error("Failed to delete");
      } else {
        queryClient.invalidateQueries({ queryKey: ["subcontractor_master"] });
        toast.success("Subcontractor deleted successfully");
      }
    }
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    // Required fields check
    if (!companyName.trim()) newErrors.companyName = "Company Name is required";
    if (!contractorName.trim()) newErrors.contractorName = "Contractor Name is required";
    if (!contactPerson.trim()) newErrors.contactPerson = "Contact Person is required";

    // Mobile Validation (10 digits)
    if (!mobile) {
      newErrors.mobile = "Mobile Number is required";
    } else if (!/^\d{10}$/.test(mobile)) {
      newErrors.mobile = "Mobile Number must be exactly 10 digits";
    }

    if (alternateMobile && !/^\d{10}$/.test(alternateMobile)) {
      newErrors.alternateMobile = "Alternate Mobile must be exactly 10 digits";
    }

    // Email validation
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      newErrors.email = "Invalid email format";
    }

    // GST number validation (15 character uppercase alphanumeric)
    if (gst && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gst.toUpperCase())) {
      newErrors.gst = "Invalid GST format (Example: 33AAAAA1111A1Z1)";
    }

    // PAN number validation (10 character uppercase alphanumeric)
    if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan.toUpperCase())) {
      newErrors.pan = "Invalid PAN format (Example: AAAAA1111A)";
    }

    // Date validation
    if (contractStart && contractEnd) {
      const start = new Date(contractStart);
      const end = new Date(contractEnd);
      if (end < start) {
        newErrors.contractEnd = "Contract End Date cannot be before Start Date";
      }
    }

    // Bank Details Validation
    if (accountNumber && confirmAccountNumber && accountNumber !== confirmAccountNumber) {
      newErrors.confirmAccountNumber = "Account numbers do not match";
    }

    if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.toUpperCase())) {
      newErrors.ifsc = "Invalid IFSC Code (Example: SBIN0001234)";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      toast.error("Please resolve validation errors before saving.");
      return false;
    }
    return true;
  };

  const handleSave = async (addAnother = false) => {
    if (!validate()) return;

    const dbPayload = {
      code,
      company_name: companyName,
      contractor_name: contractorName,
      contact_person: contactPerson,
      mobile,
      alternate_mobile: alternateMobile,
      email,
      address,
      city,
      state,
      pincode,
      status,
      gst: gst.toUpperCase(),
      pan: pan.toUpperCase(),
      msme,
      labour_license: labourLicense,
      license_expiry: licenseExpiry || null,
      contract_no: contractNo,
      contract_start: contractStart || null,
      contract_end: contractEnd || null,
      contract_type: contractType,
      billing_method: billingMethod,
      payment_terms: paymentTerms,
      currency: "INR",
      work_scope: workScope,
      total_labour: Number(totalLabour) || 0,
      skilled_labour: Number(skilledLabour) || 0,
      semi_skilled_labour: Number(semiSkilledLabour) || 0,
      helpers: Number(helpers) || 0,
      labour_availability: labourAvailability,
      bank_name: bankName,
      account_holder: accountHolder,
      account_number: accountNumber,
      ifsc: ifsc.toUpperCase(),
      branch_name: branchName,
      upi_id: upiId,
      default_labour_rate: Number(defaultLabourRate) || 0,
      tds_applicable: tdsApplicable,
      gst_applicable: gstApplicable,
      bonus_percent: Number(bonusPercent) || 0,
      penalty_percent: Number(penaltyPercent) || 0,
      remarks
    };

    let error;
    let newSupplierId = editingId;
    if (editingId) {
      const { error: err } = await (supabase as any).from("subcontractor_master").update(dbPayload).eq("id", editingId);
      error = err;
    } else {
      const { data, error: err } = await (supabase as any).from("subcontractor_master").insert([dbPayload]).select("id").single();
      error = err;
      if (data) newSupplierId = data.id;
    }

    if (error) {
      toast.error(error.message || "Failed to save subcontractor");
      return;
    }

    // Save pending machinery if created
    if (!editingId && newSupplierId && pendingMachinery.length > 0) {
      const machineryPayloads = pendingMachinery.map((m: any) => ({
        supplier_id: newSupplierId,
        machinery_type: m.machinery_type,
        monthly_rate: m.monthly_rate,
        billing_type: m.billing_type,
        no_of_billing_units_per_month: m.no_of_billing_units_per_month,
        active: true
      }));
      await (supabase as any).from("site_daily_machinery").insert(machineryPayloads);
    }

    queryClient.invalidateQueries({ queryKey: ["subcontractor_master"] });
    toast.success("Subcontractor saved successfully!");

    if (addAnother) {
      handleReset();
      generateCodes();
    } else {
      setView("list");
    }
  };

  const handleToggleWorkScope = (scope: string) => {
    setWorkScope(prev =>
      prev.includes(scope) ? prev.filter((s: any) => s !== scope) : [...prev, scope]
    );
  };

  const handleFileUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFileName.trim()) {
      toast.error("Please enter a mock file name to upload");
      return;
    }
    const newDoc: DocumentRow = {
      id: `doc-${Date.now()}`,
      name: uploadFileName.toLowerCase().endsWith(".pdf") || uploadFileName.toLowerCase().endsWith(".jpg") ? uploadFileName : `${uploadFileName}.pdf`,
      type: uploadDocType,
      date: new Date().toISOString().split("T")[0]
    };
    setDocuments(prev => [...prev, newDoc]);
    setUploadFileName("");
    toast.success(`${uploadDocType} uploaded successfully (Mock Mode)`);
  };

  const handleDeleteDoc = (docId: string) => {
    setDocuments(prev => prev.filter(d => d.id !== docId));
    toast.success("Document removed successfully");
  };

  const handleAddMachinery = async () => {
    if (!newMachinery.type) {
      toast.error("Machinery type is required.");
      return;
    }

    if (!editingId) {
      const newPending = {
        id: `temp-${Date.now()}`,
        machinery_type: newMachinery.type,
        monthly_rate: Number(newMachinery.monthlyRate) || 0,
        billing_type: newMachinery.billingType,
        no_of_billing_units_per_month: Number(newMachinery.unitsPerMonth) || 1,
        rate_per_billing_unit: (Number(newMachinery.monthlyRate) || 0) / (Number(newMachinery.unitsPerMonth) || 1),
        active: true
      };
      setPendingMachinery(prev => [...prev, newPending]);
      setNewMachinery({ type: "", monthlyRate: "", billingType: "days", unitsPerMonth: "30" });
      toast.success("Machinery staged (will be saved when you save the contractor)");
      return;
    }

    const payload = {
      supplier_id: editingId,
      machinery_type: newMachinery.type,
      monthly_rate: Number(newMachinery.monthlyRate) || 0,
      billing_type: newMachinery.billingType,
      no_of_billing_units_per_month: Number(newMachinery.unitsPerMonth) || 1,
      active: true
    };
    const { error } = await (supabase as any).from("site_daily_machinery").insert([payload]);
    if (error) {
      toast.error("Failed to add machinery");
    } else {
      toast.success("Machinery added successfully");
      setNewMachinery({ type: "", monthlyRate: "", billingType: "days", unitsPerMonth: "30" });
      refetchMachinery();
    }
  };

  const handleDeleteMachinery = async (id: string) => {
    if (id.startsWith("temp-")) {
      setPendingMachinery(prev => prev.filter(m => m.id !== id));
      toast.success("Staged machinery removed");
      return;
    }
    if (confirm("Are you sure you want to delete this machinery?")) {
      const { error } = await (supabase as any).from("site_daily_machinery").delete().eq("id", id);
      if (error) {
        toast.error("Failed to delete machinery");
      } else {
        toast.success("Machinery deleted successfully");
        refetchMachinery();
      }
    }
  };

  const fmt = (n: string | number) => {
    const num = Number(n);
    return isNaN(num) ? "₹0" : "₹" + Math.round(num).toLocaleString("en-IN");
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      {view === "list" ? (
        <div className="p-3.5 sm:p-4 space-y-3 w-full">
          {/* List Toolbar Filters */}
          <div className="flex gap-2 justify-between flex-wrap items-center bg-card p-3 rounded-md border border-border shadow-xs">
            <div className="flex items-center gap-2 max-w-sm w-full">
              <Search className="h-3.5 w-3.5 text-muted-foreground ml-2 shrink-0" />
              <Input
                placeholder="Search by company, contractor, code..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="h-8 w-full text-xs border-none shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap">Status:</span>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="w-[120px] h-8 text-xs">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Status</SelectItem>
                  <SelectItem value="Active" className="text-xs">Active</SelectItem>
                  <SelectItem value="Inactive" className="text-xs">Inactive</SelectItem>
                </SelectContent>
              </Select>

              <Button size="sm" className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold ml-1" onClick={handleNew}>
                <Plus className="h-3.5 w-3.5" /> New Subcontractor
              </Button>
            </div>
          </div>

          {/* Subcontractor Data Table */}
          <div className="border border-border rounded-md bg-card overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <Table className="w-full text-xs border-collapse">
                <TableHeader className="bg-muted/50 border-b border-border">
                  <TableRow className="text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 whitespace-nowrap">
                    <TableHead className="py-2 px-2.5 border-r border-border text-center w-12">S.No</TableHead>
                    <TableHead className="py-2 px-3 border-r border-border text-left w-24">SC Code</TableHead>
                    <TableHead className="py-2 px-3 border-r border-border text-left">Company Name</TableHead>
                    <TableHead className="py-2 px-3 border-r border-border text-left">Contractor Name</TableHead>
                    <TableHead className="py-2 px-3 border-r border-border text-left">Contact Person</TableHead>
                    <TableHead className="py-2 px-3 border-r border-border text-left w-32">Mobile Number</TableHead>
                    <TableHead className="py-2 px-3 border-r border-border text-left">Email</TableHead>
                    <TableHead className="py-2 px-3 border-r border-border text-center w-24">Status</TableHead>
                    <TableHead className="py-2 px-3 text-center w-20">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border">
                  {filteredSubcontractors.map((s: any, idx: number) => (
                    <TableRow key={s.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-2 px-2.5 border-r border-border text-center font-mono text-muted-foreground">{idx + 1}</td>
                      <td className="py-2 px-3 border-r border-border font-mono font-semibold text-primary whitespace-nowrap">{s.code}</td>
                      <td className="py-2 px-3 border-r border-border font-medium">{s.companyName || "—"}</td>
                      <td className="py-2 px-3 border-r border-border">{s.contractorName || "—"}</td>
                      <td className="py-2 px-3 border-r border-border">{s.contactPerson || "—"}</td>
                      <td className="py-2 px-3 border-r border-border tabular-nums font-mono whitespace-nowrap">{s.mobile || "—"}</td>
                      <td className="py-2 px-3 border-r border-border text-muted-foreground">{s.email || "—"}</td>
                      <td className="py-2 px-3 border-r border-border text-center">
                        <Badge className={s.status === "Active" ? "bg-green-100 text-green-700 dark:text-green-400 hover:bg-green-100 text-[10px]" : "bg-muted text-muted-foreground hover:bg-muted text-[10px]"}>
                          {s.status}
                        </Badge>
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-primary hover:bg-primary/10" onClick={() => handleEdit(s)} title="Edit">
                          <Edit2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        </Button>
                      </td>
                    </TableRow>
                  ))}
                  {filteredSubcontractors.length === 0 && (
                    <TableRow>
                      <td colSpan={9} className="text-center py-12 text-muted-foreground text-sm">
                        No subcontractors found matching current filters.
                      </td>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
          <div className="text-xs text-muted-foreground">Showing {filteredSubcontractors.length} of {list.length} subcontractors</div>
        </div>
      ) : view === "analytics" && analyticsId ? (
        <div className="p-4 sm:p-5 space-y-6 w-full">
          {/* Analytics Header with Back control */}
          <div className="flex items-center gap-3 mb-4">
            <Button variant="outline" size="sm" className="h-9 gap-1" onClick={() => { setView("list"); setAnalyticsId(null); }}>
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Register
            </Button>
            <div>
              <h2 className="text-lg font-bold text-primary flex items-center gap-2">
                <BarChart3 className="h-5 w-5" /> Cost Breakdown Analytics
              </h2>
              <p className="text-sm text-muted-foreground">Detailed view of casting work and machinery costs</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className="border border-border bg-white dark:bg-slate-950 rounded-sm p-4">
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Total Labour Cost</div>
              <div className="text-2xl font-bold text-primary">₹{analyticsData.kpis.total.toLocaleString("en-IN")}</div>
            </div>
            <div className="border border-border bg-white dark:bg-slate-950 rounded-sm p-4">
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Mould Labour</div>
              <div className="text-2xl font-bold">₹{analyticsData.kpis.mould.toLocaleString("en-IN")}</div>
            </div>
            <div className="border border-border bg-white dark:bg-slate-950 rounded-sm p-4">
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Steel Tying Labour</div>
              <div className="text-2xl font-bold">₹{analyticsData.kpis.steel.toLocaleString("en-IN")}</div>
            </div>
            <div className="border border-border bg-white dark:bg-slate-950 rounded-sm p-4">
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Concrete Casting Labour</div>
              <div className="text-2xl font-bold">₹{analyticsData.kpis.concrete.toLocaleString("en-IN")}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border-border lg:col-span-2">
              <CardHeader className="bg-muted/20 border-b border-border/50 py-4">
                <CardTitle className="text-[15px] flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-purple-600" /> Project-wise Labour Cost Breakdown
                </CardTitle>
                <CardDescription className="text-xs">Dynamic cost breakdown computed from PO Rates and DPR quantities</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="w-full overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/40 text-xs">
                      <TableRow>
                        <TableHead className="w-[40px]"></TableHead>
                        <TableHead className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-3">Project Name</TableHead>
                        <TableHead className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-3 text-right">Mould Prep</TableHead>
                        <TableHead className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-3 text-right">Steel Tied</TableHead>
                        <TableHead className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-3 text-right">Concrete Casted</TableHead>
                        <TableHead className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-3 text-right">Mould Cost</TableHead>
                        <TableHead className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-3 text-right">Steel Cost</TableHead>
                        <TableHead className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-3 text-right">Concrete Cost</TableHead>
                        <TableHead className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-3 text-right">Non-Standard Cost</TableHead>
                        <TableHead className="text-[10px] font-bold uppercase tracking-wider text-primary py-3 text-right">Total Bill</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {analyticsData.projects.map((p: any) => (
                        <React.Fragment key={p.projectCode}>
                          <TableRow className="hover:bg-muted/5 cursor-pointer text-xs" onClick={() => setExpandedProject(prev => prev === p.projectCode ? null : p.projectCode)}>
                            <TableCell className="p-2 text-center text-muted-foreground">
                              {expandedProject === p.projectCode ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            </TableCell>
                            <TableCell className="p-2 font-medium">{p.projectCode}</TableCell>
                            <TableCell className="p-2 text-right">{p.mouldQty} pcs</TableCell>
                            <TableCell className="p-2 text-right">{p.steelQty} kg</TableCell>
                            <TableCell className="p-2 text-right">{p.concreteQty} m³</TableCell>
                            <TableCell className="p-2 text-right text-muted-foreground">₹{p.mouldCost.toLocaleString("en-IN")}</TableCell>
                            <TableCell className="p-2 text-right text-muted-foreground">₹{p.steelCost.toLocaleString("en-IN")}</TableCell>
                            <TableCell className="p-2 text-right text-muted-foreground">₹{p.concreteCost.toLocaleString("en-IN")}</TableCell>
                            <TableCell className="p-2 text-right text-muted-foreground">₹{p.nonStandardCost.toLocaleString("en-IN")}</TableCell>
                            <TableCell className="p-2 text-right font-bold text-primary">₹{p.totalBill.toLocaleString("en-IN")}</TableCell>
                          </TableRow>
                          
                          {expandedProject === p.projectCode && (
                            <TableRow className="bg-muted/10">
                              <TableCell colSpan={10} className="p-4">
                                <div className="border border-border/50 rounded bg-white dark:bg-slate-950 overflow-hidden shadow-sm">
                                  <div className="bg-slate-50 dark:bg-slate-900 px-4 py-2 border-b border-border/50">
                                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">Detailed Engineering Billing Breakdown</h4>
                                  </div>
                                  <Table>
                                    <TableHeader>
                                      <TableRow>
                                        <TableHead className="text-[10px] font-bold uppercase py-2">Element ID</TableHead>
                                        <TableHead className="text-[10px] font-bold uppercase py-2">Activity Description</TableHead>
                                        <TableHead className="text-[10px] font-bold uppercase py-2 text-right">Quantity</TableHead>
                                        <TableHead className="text-[10px] font-bold uppercase py-2 text-right">Rate</TableHead>
                                        <TableHead className="text-[10px] font-bold uppercase py-2 text-right">Cost</TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {p.details.map((d: any) => (
                                        <TableRow key={d.id} className="text-xs">
                                          <TableCell className="py-1.5 font-medium">{d.elementId}</TableCell>
                                          <TableCell className="py-1.5 text-muted-foreground">{d.activity}</TableCell>
                                          <TableCell className="py-1.5 text-right">{d.quantity} {d.unit}</TableCell>
                                          <TableCell className="py-1.5 text-right">₹{d.rate}/{d.unit}</TableCell>
                                          <TableCell className="py-1.5 text-right font-medium">₹{d.cost.toLocaleString("en-IN")}</TableCell>
                                        </TableRow>
                                      ))}
                                    </TableBody>
                                  </Table>
                                </div>
                              </TableCell>
                            </TableRow>
                          )}
                        </React.Fragment>
                      ))}
                      
                      {analyticsData.projects.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={10} className="text-center py-8 text-muted-foreground text-sm">
                            No matching PO rates and DPRs to compute cost.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {list.find((s: any) => s.id === analyticsId)?.resourceType !== 'MACHINERY' && (
              <Card className="border-border lg:col-span-1">
                <CardHeader className="bg-muted/20 border-b border-border/50 py-4">
                  <CardTitle className="text-[15px] flex items-center gap-2">
                    <Activity className="h-4 w-4 text-blue-600 dark:text-blue-400" /> Element Casting Details (DPR)
                  </CardTitle>
                  <CardDescription className="text-xs">All approved casting activities performed by this contractor</CardDescription>
                </CardHeader>
                <CardContent className="p-0 max-h-[400px] overflow-y-auto">
                  <Table>
                    <TableHeader className="bg-muted/40 sticky top-0">
                      <TableRow>
                        <TableHead className="px-4 py-3">Work Date</TableHead>
                        <TableHead className="px-4 py-3">Element ID</TableHead>
                        <TableHead className="px-4 py-3">Stage</TableHead>
                        <TableHead className="px-4 py-3 text-right">Quantity</TableHead>
                        <TableHead className="px-4 py-3">Unit</TableHead>
                        <TableHead className="px-4 py-3">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {castingLogs.map((log: any) => (
                        <TableRow key={log.id} className="hover:bg-muted/5">
                          <TableCell className="px-4 py-2 font-mono text-xs">{new Date(log.work_date).toLocaleDateString("en-IN")}</TableCell>
                          <TableCell className="px-4 py-2 font-medium text-primary">{log.element_id}</TableCell>
                          <TableCell className="px-4 py-2">{log.stage}</TableCell>
                          <TableCell className="px-4 py-2 text-right">{log.quantity}</TableCell>
                          <TableCell className="px-4 py-2 text-muted-foreground text-xs">{log.unit}</TableCell>
                          <TableCell className="px-4 py-2">
                            <Badge variant="outline" className={log.status === 'Approved' ? 'bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400 border-green-200' : ''}>
                              {log.status || 'Pending'}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                      {castingLogs.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-8 text-muted-foreground text-sm">
                            No casting records found for this contractor.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}

            {list.find((s: any) => s.id === analyticsId)?.resourceType !== 'LABOUR' && (
              <Card className="border-border lg:col-span-1">
                <CardHeader className="bg-muted/20 border-b border-border/50 py-4">
                  <CardTitle className="text-[15px] flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-orange-600" /> Machinery Daily Costs
                  </CardTitle>
                  <CardDescription className="text-xs">Breakdown of daily machinery usage and associated costs</CardDescription>
                </CardHeader>
                <CardContent className="p-0 max-h-[400px] overflow-y-auto">
                  <Table>
                    <TableHeader className="bg-muted/40 sticky top-0">
                      <TableRow>
                        <TableHead className="px-4 py-3">Date</TableHead>
                        <TableHead className="px-4 py-3">Machinery Type</TableHead>
                        <TableHead className="px-4 py-3 text-right">Daily Cost</TableHead>
                        <TableHead className="px-4 py-3">Remarks</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {machineryLogs.map((log: any) => (
                        <TableRow key={log.id} className="hover:bg-muted/5">
                          <TableCell className="px-4 py-2 font-mono text-xs">{new Date(log.date).toLocaleDateString("en-IN")}</TableCell>
                          <TableCell className="px-4 py-2 font-medium">{log.machine?.machinery_type || "Unknown Machinery"}</TableCell>
                          <TableCell className="px-4 py-2 text-right font-medium text-orange-600">{fmt(log.amount)}</TableCell>
                          <TableCell className="px-4 py-2 text-muted-foreground text-xs">{log.remarks || "-"}</TableCell>
                        </TableRow>
                      ))}
                      {machineryLogs.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center py-8 text-muted-foreground text-sm">
                            No machinery cost logs found for this contractor.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      ) : (
        <div className="p-4 sm:p-5 space-y-4 w-full">
          {/* Form Header with Back control */}
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" className="h-9 gap-1" onClick={() => setView("list")}>
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Register
            </Button>
            <div>
              <h2 className="text-base font-semibold">{editingId ? `Edit Subcontractor: ${code}` : "Register New Subcontractor"}</h2>
              <p className="text-xs text-muted-foreground">Complete the sections below. Fields marked with * are required.</p>
            </div>
          </div>

          {/* Stacked Unified Grid Form (one by one) */}
          <div className="rounded-md border border-border bg-card overflow-hidden divide-y divide-border">

            {/* Section 1: General Details */}
            <Card className="border-0 rounded-none shadow-none bg-transparent">
              <CardHeader className="py-3 bg-muted/20 border-b border-border/40">
                <CardTitle className="text-sm font-semibold flex items-center gap-2 text-primary">
                  <CheckCircle2 className="h-4 w-4" /> 1. General Details
                </CardTitle>
                <CardDescription className="text-[11px]">Primary subcontractor identities and contacts</CardDescription>
              </CardHeader>
              <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Subcontractor Code (Auto)</Label>
                  <Input value={code} disabled className="h-9 font-mono bg-muted/30" />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <Label htmlFor="statusToggle" className="text-xs font-semibold">Status</Label>
                    <Badge className={status === "Active" ? "bg-green-100 text-green-700 dark:text-green-400" : "bg-muted text-muted-foreground"}>{status}</Badge>
                  </div>
                  <div className="flex items-center h-9">
                    <Switch
                      id="statusToggle"
                      checked={status === "Active"}
                      onCheckedChange={(checked) => setStatus(checked ? "Active" : "Inactive")}
                    />
                    <span className="text-xs text-muted-foreground ml-2 font-medium">Toggle Status</span>
                  </div>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="companyName" className="text-xs font-semibold">Company Name *</Label>
                  <Input
                    id="companyName"
                    placeholder="Enter company legal name"
                    value={companyName}
                    onChange={e => setCompanyName(e.target.value)}
                    className={cn("h-9", errors.companyName && "border-destructive focus-visible:ring-destructive")}
                  />
                  {errors.companyName && <p className="text-[10px] text-destructive flex items-center gap-0.5 mt-0.5"><AlertCircle className="h-3 w-3" /> {errors.companyName}</p>}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="contractorName" className="text-xs font-semibold">Contractor Name *</Label>
                  <Input
                    id="contractorName"
                    placeholder="Proprietor/MD name"
                    value={contractorName}
                    onChange={e => setContractorName(e.target.value)}
                    className={cn("h-9", errors.contractorName && "border-destructive focus-visible:ring-destructive")}
                  />
                  {errors.contractorName && <p className="text-[10px] text-destructive flex items-center gap-0.5 mt-0.5"><AlertCircle className="h-3 w-3" /> {errors.contractorName}</p>}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="contactPerson" className="text-xs font-semibold">Contact Person *</Label>
                  <Input
                    id="contactPerson"
                    placeholder="POC at plant site"
                    value={contactPerson}
                    onChange={e => setContactPerson(e.target.value)}
                    className={cn("h-9", errors.contactPerson && "border-destructive focus-visible:ring-destructive")}
                  />
                  {errors.contactPerson && <p className="text-[10px] text-destructive flex items-center gap-0.5 mt-0.5"><AlertCircle className="h-3 w-3" /> {errors.contactPerson}</p>}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="mobile" className="text-xs font-semibold">Mobile Number *</Label>
                  <Input
                    id="mobile"
                    maxLength={10}
                    placeholder="10-digit number"
                    value={mobile}
                    onChange={e => setMobile(e.target.value.replace(/\D/g, ""))}
                    className={cn("h-9", errors.mobile && "border-destructive focus-visible:ring-destructive")}
                  />
                  {errors.mobile && <p className="text-[10px] text-destructive flex items-center gap-0.5 mt-0.5"><AlertCircle className="h-3 w-3" /> {errors.mobile}</p>}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="alternateMobile" className="text-xs font-semibold">Alternate Mobile</Label>
                  <Input
                    id="alternateMobile"
                    maxLength={10}
                    placeholder="Backup mobile"
                    value={alternateMobile}
                    onChange={e => setAlternateMobile(e.target.value.replace(/\D/g, ""))}
                    className={cn("h-9", errors.alternateMobile && "border-destructive focus-visible:ring-destructive")}
                  />
                  {errors.alternateMobile && <p className="text-[10px] text-destructive flex items-center gap-0.5 mt-0.5"><AlertCircle className="h-3 w-3" /> {errors.alternateMobile}</p>}
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="email" className="text-xs font-semibold">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="name@company.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className={cn("h-9", errors.email && "border-destructive focus-visible:ring-destructive")}
                  />
                  {errors.email && <p className="text-[10px] text-destructive flex items-center gap-0.5 mt-0.5"><AlertCircle className="h-3 w-3" /> {errors.email}</p>}
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="address" className="text-xs font-semibold">Office Address</Label>
                  <Textarea
                    id="address"
                    placeholder="Enter full postal address"
                    value={address}
                    onChange={e => setAddress(e.target.value)}
                    className="min-h-[38px] h-9 py-2 text-xs resize-none"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="city" className="text-xs font-semibold">City</Label>
                  <Input id="city" placeholder="City" value={city} onChange={e => setCity(e.target.value)} className="h-9" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="state" className="text-xs font-semibold">State</Label>
                  <Input id="state" placeholder="State" value={state} onChange={e => setState(e.target.value)} className="h-9" />
                </div>
                <div className="space-y-1 sm:col-span-2 lg:col-span-2">
                  <Label htmlFor="pincode" className="text-xs font-semibold">Pincode</Label>
                  <Input
                    id="pincode"
                    maxLength={6}
                    placeholder="6-digit PIN"
                    value={pincode}
                    onChange={e => setPincode(e.target.value.replace(/\D/g, ""))}
                    className="h-9"
                  />
                </div>
              </CardContent>
            </Card>

            {/* Card 2: Business Details */}
            <Card className="border-0 rounded-none shadow-none bg-transparent">
              <CardHeader className="py-3 bg-muted/20 border-b border-border/40">
                <CardTitle className="text-sm font-semibold flex items-center gap-2 text-primary">
                  <CheckCircle2 className="h-4 w-4" /> 2. Business Details
                </CardTitle>
                <CardDescription className="text-[11px]">Taxation numbers and licensing details</CardDescription>
              </CardHeader>
              <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="gst" className="text-xs font-semibold">GST Number</Label>
                  <Input
                    id="gst"
                    maxLength={15}
                    placeholder="e.g. 33AAAAA1111A1Z1"
                    value={gst}
                    onChange={e => setGst(e.target.value)}
                    className={cn("h-9 font-mono uppercase", errors.gst && "border-destructive focus-visible:ring-destructive")}
                  />
                  {errors.gst && <p className="text-[10px] text-destructive flex items-center gap-0.5 mt-0.5"><AlertCircle className="h-3 w-3" /> {errors.gst}</p>}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="pan" className="text-xs font-semibold">PAN Number</Label>
                  <Input
                    id="pan"
                    maxLength={10}
                    placeholder="e.g. AAAAA1111A"
                    value={pan}
                    onChange={e => setPan(e.target.value)}
                    className={cn("h-9 font-mono uppercase", errors.pan && "border-destructive focus-visible:ring-destructive")}
                  />
                  {errors.pan && <p className="text-[10px] text-destructive flex items-center gap-0.5 mt-0.5"><AlertCircle className="h-3 w-3" /> {errors.pan}</p>}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="msme" className="text-xs font-semibold">MSME Registration Number</Label>
                  <Input
                    id="msme"
                    placeholder="e.g. UDYAM-XX-00-0000000"
                    value={msme}
                    onChange={e => setMsme(e.target.value)}
                    className="h-9"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="labourLicense" className="text-xs font-semibold">Labour License Number</Label>
                  <Input
                    id="labourLicense"
                    placeholder="License no."
                    value={labourLicense}
                    onChange={e => setLabourLicense(e.target.value)}
                    className="h-9"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="licenseExpiry" className="text-xs font-semibold">License Expiry Date</Label>
                  <Input
                    id="licenseExpiry"
                    type="date"
                    value={licenseExpiry}
                    onChange={e => setLicenseExpiry(e.target.value)}
                    className="h-9"
                  />
                </div>
              </CardContent>
            </Card>

            {/* Card 3: Payment Details */}
            <Card className="border-0 rounded-none shadow-none bg-transparent">
              <CardHeader className="py-3 bg-muted/20 border-b border-border/40">
                <CardTitle className="text-sm font-semibold flex items-center gap-2 text-primary">
                  <CheckCircle2 className="h-4 w-4" /> 3. Payment Details
                </CardTitle>
                <CardDescription className="text-[11px]">Bank account info for billing disbursements</CardDescription>
              </CardHeader>
              <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bankName" className="text-xs font-semibold">Bank Name</Label>
                  <Input id="bankName" placeholder="e.g. State Bank of India" value={bankName} onChange={e => setBankName(e.target.value)} className="h-9" />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="accountHolder" className="text-xs font-semibold">Account Holder Name</Label>
                  <Input id="accountHolder" placeholder="As shown in passbook" value={accountHolder} onChange={e => setAccountHolder(e.target.value)} className="h-9" />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="accountNumber" className="text-xs font-semibold">Account Number</Label>
                  <Input
                    id="accountNumber"
                    type="password"
                    placeholder="Account number"
                    value={accountNumber}
                    onChange={e => setAccountNumber(e.target.value)}
                    className="h-9"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="confirmAccountNumber" className="text-xs font-semibold">Confirm Account Number</Label>
                  <Input
                    id="confirmAccountNumber"
                    placeholder="Retype account number"
                    value={confirmAccountNumber}
                    onChange={e => setConfirmAccountNumber(e.target.value)}
                    className={cn("h-9", errors.confirmAccountNumber && "border-destructive focus-visible:ring-destructive")}
                  />
                  {errors.confirmAccountNumber && <p className="text-[10px] text-destructive flex items-center gap-0.5 mt-0.5"><AlertCircle className="h-3 w-3" /> {errors.confirmAccountNumber}</p>}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="ifsc" className="text-xs font-semibold">IFSC Code</Label>
                  <Input
                    id="ifsc"
                    maxLength={11}
                    placeholder="e.g. SBIN0001234"
                    value={ifsc}
                    onChange={e => setIfsc(e.target.value)}
                    className={cn("h-9 font-mono uppercase", errors.ifsc && "border-destructive focus-visible:ring-destructive")}
                  />
                  {errors.ifsc && <p className="text-[10px] text-destructive flex items-center gap-0.5 mt-0.5"><AlertCircle className="h-3 w-3" /> {errors.ifsc}</p>}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="branchName" className="text-xs font-semibold">Branch Name</Label>
                  <Input id="branchName" placeholder="Branch location" value={branchName} onChange={e => setBranchName(e.target.value)} className="h-9" />
                </div>

                <div className="space-y-1 sm:col-span-2 lg:col-span-2">
                  <Label htmlFor="upiId" className="text-xs font-semibold">UPI ID (Optional)</Label>
                  <Input id="upiId" placeholder="username@bank" value={upiId} onChange={e => setUpiId(e.target.value)} className="h-9 font-mono text-xs" />
                </div>
              </CardContent>
            </Card>

            {/* Card 4: Document Upload */}
            <Card className="border-0 rounded-none shadow-none bg-transparent">
              <CardHeader className="py-3 bg-muted/20 border-b border-border/40">
                <CardTitle className="text-sm font-semibold flex items-center gap-2 text-primary">
                  <CheckCircle2 className="h-4 w-4" /> 4. Document Register & Attachments
                </CardTitle>
                <CardDescription className="text-[11px]">Upload and manage subcontractor licenses and certifications</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                {/* Upload Form simulation */}
                <div className="flex gap-3 flex-wrap items-end bg-muted/20 border border-border/80 p-4 rounded-xl">
                  <div className="flex-1 min-w-[200px] space-y-1">
                    <Label className="text-xs font-semibold">Document Type</Label>
                    <Select value={uploadDocType} onValueChange={setUploadDocType}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {DOCUMENT_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex-[2] min-w-[280px] space-y-1">
                    <Label htmlFor="fileNameInput" className="text-xs font-semibold">File Name (Mock Upload)</Label>
                    <div className="flex gap-2">
                      <Input
                        id="fileNameInput"
                        placeholder="e.g. state_license_2026"
                        value={uploadFileName}
                        onChange={e => setUploadFileName(e.target.value)}
                        className="h-9 bg-card"
                      />
                    </div>
                  </div>
                  <Button type="button" size="sm" className="h-9 gap-1.5" onClick={handleFileUpload}><Upload className="h-3.5 w-3.5" /> Attach File</Button>
                </div>

                {/* Uploaded Documents List */}
                <div className="border border-border rounded-lg overflow-hidden bg-card mt-3">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="py-2.5">File Name</TableHead>
                        <TableHead className="py-2.5">Document Type</TableHead>
                        <TableHead className="py-2.5">Upload Date</TableHead>
                        <TableHead className="text-right py-2.5 w-[150px]">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="text-xs">
                      {documents.map((doc) => (
                        <TableRow key={doc.id} className="hover:bg-muted/5">
                          <TableCell className="font-medium flex items-center gap-1.5 py-2">
                            <FileText className="h-4 w-4 text-primary" /> {doc.name}
                          </TableCell>
                          <TableCell className="py-2">{doc.type}</TableCell>
                          <TableCell className="py-2 font-mono">{doc.date}</TableCell>
                          <TableCell className="text-right py-2 space-x-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              type="button"
                              onClick={() => toast.info(`Viewing mock file: ${doc.name}`)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              type="button"
                              onClick={() => toast.success(`Downloaded ${doc.name} successfully!`)}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive hover:bg-destructive/10"
                              type="button"
                              onClick={() => handleDeleteDoc(doc.id)}
                            >
                              <Trash className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                      {documents.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center py-6 text-muted-foreground">
                            No files attached. Upload certificates or agreement copies.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {/* Card 5: Associated Machinery */}
            <Card className="border-0 rounded-none shadow-none bg-transparent">
              <CardHeader className="py-3 bg-muted/20 border-b border-border/40">
                <CardTitle className="text-sm font-semibold flex items-center gap-2 text-primary">
                  <CheckCircle2 className="h-4 w-4" /> 5. Associated Machinery
                </CardTitle>
                <CardDescription className="text-[11px]">Define machinery supplied by this contractor and their rates.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                <>
                  {/* Add Machinery Form */}
                  <div className="flex gap-3 flex-wrap items-end bg-muted/20 border border-border/80 p-4 rounded-xl">
                    <div className="flex-1 min-w-[200px] space-y-1">
                      <Label className="text-xs font-semibold">Machinery Type / Name</Label>
                      <Input
                        placeholder="e.g. 50T Crane"
                        value={newMachinery.type}
                        onChange={e => setNewMachinery({ ...newMachinery, type: e.target.value })}
                        className="h-9 bg-card"
                      />
                    </div>
                    <div className="flex-1 min-w-[120px] space-y-1">
                      <Label className="text-xs font-semibold">Monthly Rate (₹)</Label>
                      <Input
                        type="number"
                        placeholder="0"
                        value={newMachinery.monthlyRate}
                        onChange={e => setNewMachinery({ ...newMachinery, monthlyRate: e.target.value })}
                        className="h-9 bg-card"
                      />
                    </div>
                    <div className="flex-1 min-w-[120px] space-y-1">
                      <Label className="text-xs font-semibold">Billing Basis</Label>
                      <Select value={newMachinery.billingType} onValueChange={v => setNewMachinery({ ...newMachinery, billingType: v })}>
                        <SelectTrigger className="h-9 bg-card"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="days">Per Day</SelectItem>
                          <SelectItem value="hours">Per Hour</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex-1 min-w-[120px] space-y-1">
                      <Label className="text-xs font-semibold">Units/Month ({newMachinery.billingType})</Label>
                      <Input
                        type="number"
                        value={newMachinery.unitsPerMonth}
                        onChange={e => setNewMachinery({ ...newMachinery, unitsPerMonth: e.target.value })}
                        className="h-9 bg-card"
                      />
                    </div>
                    <Button type="button" size="sm" className="h-9 gap-1.5" onClick={handleAddMachinery}><Plus className="h-3.5 w-3.5" /> Add</Button>
                  </div>

                  {/* Machinery List Table */}
                  <div className="border border-border rounded-lg overflow-hidden bg-card mt-3">
                    <Table>
                      <TableHeader className="bg-muted/40">
                        <TableRow>
                          <TableHead className="py-2.5">Machinery Type</TableHead>
                          <TableHead className="py-2.5 text-right">Monthly Rate</TableHead>
                          <TableHead className="py-2.5">Billing Basis</TableHead>
                          <TableHead className="py-2.5">Units/Month</TableHead>
                          <TableHead className="py-2.5 text-right">Effective Rate</TableHead>
                          <TableHead className="text-right py-2.5 w-[80px]">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="text-xs">
                        {(editingId ? dbMachinery : pendingMachinery).map((m: any) => (
                          <TableRow key={m.id} className="hover:bg-muted/5">
                            <TableCell className="font-medium py-2">{m.machinery_type || m.type}</TableCell>
                            <TableCell className="py-2 text-right">{fmt(m.monthly_rate || m.monthlyRate)}</TableCell>
                            <TableCell className="py-2">{(m.billing_type || m.billingType) === 'days' ? 'Per Day' : 'Per Hour'}</TableCell>
                            <TableCell className="py-2">{m.no_of_billing_units_per_month || m.unitsPerMonth}</TableCell>
                            <TableCell className="py-2 text-right font-medium text-primary">
                              {fmt(m.rate_per_billing_unit || (Number(m.monthlyRate) / Number(m.unitsPerMonth)))} / {(m.billing_type || m.billingType) === 'days' ? 'day' : 'hr'}
                            </TableCell>
                            <TableCell className="text-right py-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive hover:bg-destructive/10"
                                type="button"
                                onClick={() => handleDeleteMachinery(m.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                        {(editingId ? dbMachinery : pendingMachinery).length === 0 && (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                              No machinery configured for this subcontractor.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Sticky Bottom Form Action Panel */}
      {view === "form" && (
        <div className="fixed bottom-0 left-0 right-0 z-50 bg-background/90 backdrop-blur-xs border-t border-border py-3 px-8 flex justify-between items-center shadow-lg animate-in fade-in slide-in-from-bottom-5">
          <Button variant="outline" size="sm" onClick={() => setView("list")} className="h-9 gap-1">
            <ArrowLeft className="h-3.5 w-3.5" /> Cancel & Exit
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={handleReset} className="h-9 gap-1 text-muted-foreground hover:text-foreground">
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
            {!editingId && (
              <Button variant="secondary" size="sm" onClick={() => handleSave(true)} className="h-9">
                Save & Add Another
              </Button>
            )}
            <Button size="sm" onClick={() => handleSave(false)} className="h-9 gap-1.5 bg-primary text-primary-foreground">
              <Save className="h-3.5 w-3.5" /> {editingId ? "Update Master" : "Save Subcontractor"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
