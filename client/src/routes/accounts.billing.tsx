import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState } from "react";
import { Plus, Receipt, FileText } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

export const Route = createFileRoute("/accounts/billing")({
  head: () => ({ meta: [{ title: "Sales & RA Billing · Precast ERP" }] }),
  component: SalesBillingPage,
});

type Customer = { id: string; customer_name: string; gst_no: string | null };

const HOME_STATE_CODE = "33"; // Tamil Nadu

/** The first two digits of a GSTIN are the state code. */
const stateCodeFromGstin = (gstin?: string | null) => /^\d{2}/.exec(String(gstin || "").trim())?.[0] || "";

const inr = (v: any, digits = 2) => `₹ ${Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: digits })}`;
type CostCentre = { id: string; cost_centre_id: string; cost_centre: string; project_id: string | null; project?: { project_name: string } | null };

function SalesBillingPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState("invoices");

  // Dialog controllers
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [raOpen, setRaOpen] = useState(false);
  const [challanOpen, setChallanOpen] = useState(false);

  // Core Master Data
  const { data: costCentres = [] } = useQuery({
    queryKey: ["cost_centres_list"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("cost_centre_master").select("id, cost_centre_id, cost_centre, project_id, project:project_master(project_name)").order("cost_centre");
      if (error) { reportLoadError("cost centres", error); throw error; }
      return (data || []) as CostCentre[];
    }
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["billing_customers"],
    queryFn: async () => {
      // Customers are kept on sales enquiries; list each name once, preferring a row that has a GSTIN
      const { data, error } = await (supabase as any).from("sales_enquiries").select("id, customer_name, gst_no").order("customer_name");
      if (error) { reportLoadError("customers", error); throw error; }
      const byName = new Map<string, Customer>();
      ((data || []) as Customer[]).forEach((c) => {
        const key = (c.customer_name || "").trim().toLowerCase();
        if (key && (!byName.has(key) || (!byName.get(key)!.gst_no && c.gst_no))) byName.set(key, c);
      });
      return Array.from(byName.values());
    }
  });

  // Queries for billing lists
  const { data: invoices = [], isLoading: loadingInvoices } = useQuery({
    queryKey: ["sales_invoices"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("sales_invoices").select("*, cost_centre:cost_centre_master(cost_centre)").order("invoice_date", { ascending: false });
      if (error) { reportLoadError("sales invoices", error); throw error; }
      return data || [];
    }
  });

  const { data: raBills = [], isLoading: loadingRABills } = useQuery({
    queryKey: ["ra_bills"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("ra_bills").select("*, cost_centre:cost_centre_master(cost_centre, cost_centre_id)").order("date", { ascending: false });
      if (error) { reportLoadError("RA bills", error); throw error; }
      return data || [];
    }
  });

  const { data: challans = [], isLoading: loadingChallans } = useQuery({
    queryKey: ["delivery_challans"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("delivery_challans").select("*, cost_centre:cost_centre_master(cost_centre)").order("dc_date", { ascending: false });
      if (error) { reportLoadError("delivery challans", error); throw error; }
      return data || [];
    }
  });

  // Invoice Form State
  const [invNo, setInvNo] = useState("");
  const [invDate, setInvDate] = useState(new Date().toISOString().slice(0, 10));
  const [invCustId, setInvCustId] = useState("");
  const [invStateCode, setInvStateCode] = useState(HOME_STATE_CODE);
  const [invCCId, setInvCCId] = useState("");
  const [invTaxVal, setInvTaxVal] = useState("0");
  const [invGstRate, setInvGstRate] = useState("18");
  const [invFreight, setInvFreight] = useState("0");
  const [invEway, setInvEway] = useState("");
  const [invIrn, setInvIrn] = useState("");
  const [invRevChg, setInvRevChg] = useState(false);
  const [invRemarks, setInvRemarks] = useState("");

  // RA Bill Form State
  const [raNo, setRaNo] = useState("");
  const [raDate, setRaDate] = useState(new Date().toISOString().slice(0, 10));
  const [raCCId, setRaCCId] = useState("");
  const [raDesc, setRaDesc] = useState("");
  const [raVal, setRaVal] = useState("0");
  const [raGstRate, setRaGstRate] = useState("18");
  const [raRetentionPct, setRaRetentionPct] = useState("5");
  const [raAdvanceAdj, setRaAdvanceAdj] = useState("0");
  const [raTdsClient, setRaTdsClient] = useState("0");
  const [raRemarks, setRaRemarks] = useState("");

  // Challan Form State
  const [chNo, setChNo] = useState("");
  const [chDate, setChDate] = useState(new Date().toISOString().slice(0, 10));
  const [chCCId, setChCCId] = useState("");
  const [chRecipient, setChRecipient] = useState("");
  const [chAddress, setChAddress] = useState("");
  const [chVehicle, setChVehicle] = useState("");
  const [chDriver, setChDriver] = useState("");
  const [chItemsText, setChItemsText] = useState("");

  // Place of supply decides CGST+SGST or IGST. It is filled from the GSTIN and stays editable.
  const handleInvoiceCustomerChange = (custId: string) => {
    setInvCustId(custId);
    setInvStateCode(stateCodeFromGstin(customers.find(c => c.id === custId)?.gst_no) || HOME_STATE_CODE);
  };

  // Auto-calculated fields for Invoice
  const handleInvoiceCCChange = (ccId: string) => {
    setInvCCId(ccId);
    const cc = costCentres.find(c => c.id === ccId);
    if (cc) {
      const matchingCust = customers.find(c => c.customer_name.toLowerCase().includes(cc.cost_centre.toLowerCase().split(" ")[0]));
      if (matchingCust) handleInvoiceCustomerChange(matchingCust.id);
    }
  };

  // Mutators
  const createInvoiceMut = useMutation({
    mutationFn: async () => {
      const cust = customers.find(c => c.id === invCustId);
      const cc = costCentres.find(c => c.id === invCCId);
      
      const taxVal = Number(invTaxVal) || 0;
      const rate = Number(invGstRate) || 0;
      const freight = Number(invFreight) || 0;

      if (!cust) throw new Error("Please select a customer.");
      const placeOfSupply = invStateCode.trim();
      if (!/^\d{2}$/.test(placeOfSupply)) throw new Error("Enter the 2-digit state code for the place of supply.");
      const isInterstate = placeOfSupply !== HOME_STATE_CODE;

      let cgst_rate = 0, cgst_amount = 0, sgst_rate = 0, sgst_amount = 0, igst_rate = 0, igst_amount = 0;
      if (isInterstate) {
        igst_rate = rate;
        igst_amount = (taxVal * rate) / 100;
      } else {
        cgst_rate = rate / 2;
        cgst_amount = (taxVal * (rate / 2)) / 100;
        sgst_rate = rate / 2;
        sgst_amount = (taxVal * (rate / 2)) / 100;
      }

      const freightGstAmount = (freight * 18) / 100;
      const grand_total = taxVal + cgst_amount + sgst_amount + igst_amount + freight + freightGstAmount;

      const payload = {
        invoice_no: invNo,
        invoice_date: invDate,
        customer_name: cust.customer_name,
        cost_centre_id: invCCId || null,
        project_id: cc?.project_id || null,
        place_of_supply: placeOfSupply,
        invoice_amount: taxVal,
        tax_amount: cgst_amount + sgst_amount + igst_amount + freightGstAmount,
        cgst_rate,
        cgst_amount,
        sgst_rate,
        sgst_amount,
        igst_rate,
        igst_amount,
        freight_charges: freight,
        freight_gst_rate: 18,
        freight_gst_amount: freightGstAmount,
        total_amount: grand_total,
        eway_bill_no: invEway || null,
        irn_no: invIrn || null,
        reverse_charge: invRevChg,
        notes: invRemarks || null,
      };

      const { error } = await (supabase as any).from("sales_invoices").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sales_invoices"] });
      toast.success("Invoice generated successfully");
      setInvoiceOpen(false);
      resetInvoiceForm();
    },
    onError: (e: Error) => toast.error(e.message)
  });

  const createRAMut = useMutation({
    mutationFn: async () => {
      const cc = costCentres.find(c => c.id === raCCId);
      const val = Number(raVal) || 0;
      const gstRate = Number(raGstRate) || 0;
      const gstAmt = (val * gstRate) / 100;
      const retentionPct = Number(raRetentionPct) || 0;
      const retentionAmt = (val * retentionPct) / 100;
      const advAdj = Number(raAdvanceAdj) || 0;
      const tds = Number(raTdsClient) || 0;

      const netPayable = val + gstAmt - retentionAmt - advAdj - tds;

      const payload = {
        bill_no: raNo,
        date: raDate,
        cost_centre_id: raCCId,
        project_id: cc?.project_id || null,
        milestone_description: raDesc,
        certified_value: val,
        gst_rate: gstRate,
        gst_amount: gstAmt,
        retention_percent: retentionPct,
        retention_amount: retentionAmt,
        mobilization_adjustment: advAdj,
        tds_deducted_by_client: tds,
        net_payable: netPayable,
        status: "Pending",
        remarks: raRemarks || null,
      };

      const { error } = await (supabase as any).from("ra_bills").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ra_bills"] });
      toast.success("Milestone RA Bill recorded successfully");
      setRaOpen(false);
      resetRaForm();
    },
    onError: (e: Error) => toast.error(e.message)
  });

  const createChallanMut = useMutation({
    mutationFn: async () => {
      const cc = costCentres.find(c => c.id === chCCId);
      const payload = {
        id: crypto.randomUUID(),
        dc_number: chNo,
        dc_date: chDate,
        cost_centre_id: chCCId || null,
        project_id: cc?.project_id || null,
        project_name: cc?.project?.project_name || cc?.cost_centre || "",
        client_name: chRecipient,
        site_address: chAddress,
        vehicle_number: chVehicle,
        driver_name: chDriver,
        items: chItemsText.split("\n").map((l) => l.trim()).filter(Boolean).map((description, i) => ({ id: `item-${i + 1}`, s_no: i + 1, description })),
        status: "Pending"
      };

      const { error } = await (supabase as any).from("delivery_challans").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["delivery_challans"] });
      toast.success("Delivery Challan issued successfully");
      setChallanOpen(false);
      resetChallanForm();
    },
    onError: (e: Error) => toast.error(e.message)
  });

  const resetInvoiceForm = () => {
    setInvNo(""); setInvCustId(""); setInvStateCode(HOME_STATE_CODE); setInvCCId(""); setInvTaxVal("0"); setInvFreight("0");
    setInvEway(""); setInvIrn(""); setInvRevChg(false); setInvRemarks("");
  };

  const resetRaForm = () => {
    setRaNo(""); setRaCCId(""); setRaDesc(""); setRaVal("0"); setRaAdvanceAdj("0"); setRaTdsClient("0"); setRaRemarks("");
  };

  const resetChallanForm = () => {
    setChNo(""); setChCCId(""); setChRecipient(""); setChAddress(""); setChVehicle(""); setChDriver(""); setChItemsText("");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales & RA Billing Ledger"
        actions={
          <div className="flex items-center gap-2">
            {activeTab === "invoices" && (
              <Button size="sm" className="gap-1.5" onClick={() => { resetInvoiceForm(); setInvoiceOpen(true); }}>
                <Plus className="h-3.5 w-3.5" /> Product Invoice
              </Button>
            )}
            {activeTab === "rabills" && (
              <Button size="sm" className="gap-1.5" onClick={() => { resetRaForm(); setRaOpen(true); }}>
                <Plus className="h-3.5 w-3.5" /> RA Bill Milestone
              </Button>
            )}
            {activeTab === "challans" && (
              <Button size="sm" className="gap-1.5" onClick={() => { resetChallanForm(); setChallanOpen(true); }}>
                <Plus className="h-3.5 w-3.5" /> New Challan
              </Button>
            )}
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="bg-zinc-100 p-1 border border-zinc-200 rounded-lg">
          <TabsTrigger value="invoices" className="text-xs px-4">Standard Invoices</TabsTrigger>
          <TabsTrigger value="rabills" className="text-xs px-4">Project RA Bills (Milestones)</TabsTrigger>
          <TabsTrigger value="challans" className="text-xs px-4">Delivery Challans</TabsTrigger>
        </TabsList>

        {/* TAB 1: PRODUCT INVOICES */}
        <TabsContent value="invoices" className="mt-4">
          <div className="overflow-x-auto border border-zinc-200 rounded-lg bg-white dark:bg-slate-950 shadow-sm">
            {loadingInvoices ? (
              <div className="p-8 text-center text-muted-foreground">Loading sales invoices...</div>
            ) : invoices.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground italic">No product invoices logged.</div>
            ) : (
              <table className="w-full text-[13px] text-left">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                  <tr>
                    <th className="px-4 py-3 border-r border-zinc-200 w-36">Invoice No.</th>
                    <th className="px-4 py-3 border-r border-zinc-200 w-32">Date</th>
                    <th className="px-4 py-3 border-r border-zinc-200">Customer</th>
                    <th className="px-4 py-3 border-r border-zinc-200">Cost Centre</th>
                    <th className="px-4 py-3 border-r border-zinc-200 text-right w-36">Taxable Value</th>
                    <th className="px-4 py-3 border-r border-zinc-200 text-right w-32">GST splits</th>
                    <th className="px-4 py-3 border-r border-zinc-200 text-right w-36 text-zinc-950 font-extrabold bg-zinc-50/40">Grand Total</th>
                    <th className="px-4 py-3 w-40">E-way Bill / IRN</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-zinc-800 font-mono text-[12px]">
                  {invoices.map((row: any) => (
                    <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                      <td className="px-4 py-2.5 font-bold text-zinc-900 border-r border-zinc-200">{row.invoice_no}</td>
                      <td className="px-4 py-2.5 font-sans border-r border-zinc-200">{row.invoice_date}</td>
                      <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.customer_name}</td>
                      <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.cost_centre?.cost_centre || "-"}</td>
                      <td className="px-4 py-2.5 text-right border-r border-zinc-200">{inr(row.invoice_amount)}</td>
                      <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-[10px] text-zinc-500 font-sans leading-tight">
                        {row.igst_amount > 0 ? (
                          <div>IGST: {inr(row.igst_amount, 0)}</div>
                        ) : row.cgst_amount == null ? (
                          <div>GST: {inr(row.tax_amount, 0)}</div>
                        ) : (
                          <div>CGST: {inr(row.cgst_amount, 0)}<br/>SGST: {inr(row.sgst_amount, 0)}</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-extrabold text-zinc-950 bg-zinc-50/40">{inr(row.total_amount)}</td>
                      <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-[10px] text-zinc-500 truncate max-w-[150px]">
                        {row.eway_bill_no && <div>EW: {row.eway_bill_no}</div>}
                        {row.irn_no && <div className="truncate">IRN: {row.irn_no.substring(0, 10)}...</div>}
                        {!row.eway_bill_no && !row.irn_no && "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </TabsContent>

        {/* TAB 2: RA BILLS */}
        <TabsContent value="rabills" className="mt-4">
          <div className="overflow-x-auto border border-zinc-200 rounded-lg bg-white dark:bg-slate-950 shadow-sm">
            {loadingRABills ? (
              <div className="p-8 text-center text-muted-foreground">Loading RA bills...</div>
            ) : raBills.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground italic">No project RA milestone bills found.</div>
            ) : (
              <table className="w-full text-[13px] text-left">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                  <tr>
                    <th className="px-4 py-3 border-r border-zinc-200 w-36">Bill No.</th>
                    <th className="px-4 py-3 border-r border-zinc-200 w-32">Date</th>
                    <th className="px-4 py-3 border-r border-zinc-200">Cost Centre</th>
                    <th className="px-4 py-3 border-r border-zinc-200">Milestone Stage</th>
                    <th className="px-4 py-3 border-r border-zinc-200 text-right w-36">Certified Value</th>
                    <th className="px-4 py-3 border-r border-zinc-200 text-right w-32">Deductions</th>
                    <th className="px-4 py-3 border-r border-zinc-200 text-right w-36 text-zinc-950 font-extrabold bg-zinc-50/40">Net Payable</th>
                    <th className="px-4 py-3 w-32 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-zinc-800 font-mono text-[12px]">
                  {raBills.map((row: any) => (
                    <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                      <td className="px-4 py-2.5 font-bold text-zinc-900 border-r border-zinc-200">{row.bill_no}</td>
                      <td className="px-4 py-2.5 font-sans border-r border-zinc-200">{row.date}</td>
                      <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.cost_centre?.cost_centre}</td>
                      <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.milestone_description}</td>
                      <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {row.certified_value.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-[10px] text-red-700 dark:text-red-400 font-sans leading-tight">
                        <div>Ret: ₹{row.retention_amount.toLocaleString("en-IN")}</div>
                        {row.mobilization_adjustment > 0 && <div>Mob Adj: ₹{row.mobilization_adjustment.toLocaleString("en-IN")}</div>}
                        {row.tds_deducted_by_client > 0 && <div>TDS: ₹{row.tds_deducted_by_client.toLocaleString("en-IN")}</div>}
                      </td>
                      <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-extrabold text-zinc-950 bg-zinc-50/40">₹ {row.net_payable.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      <td className="px-4 py-1.5 text-center font-sans">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold ${
                          row.status === "Certified" ? "bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400 border border-green-200" : "bg-yellow-50 dark:bg-yellow-950/30 text-yellow-700 dark:text-yellow-500 border border-yellow-200"
                        }`}>{row.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </TabsContent>

        {/* TAB 3: CHALLANS */}
        <TabsContent value="challans" className="mt-4">
          <div className="overflow-x-auto border border-zinc-200 rounded-lg bg-white dark:bg-slate-950 shadow-sm">
            {loadingChallans ? (
              <div className="p-8 text-center text-muted-foreground">Loading challans...</div>
            ) : challans.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground italic">No delivery challans issued.</div>
            ) : (
              <table className="w-full text-[13px] text-left">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                  <tr>
                    <th className="px-4 py-3 border-r border-zinc-200 w-36">Challan No.</th>
                    <th className="px-4 py-3 border-r border-zinc-200 w-32">Date</th>
                    <th className="px-4 py-3 border-r border-zinc-200">Destination Cost Centre</th>
                    <th className="px-4 py-3 border-r border-zinc-200">Recipient</th>
                    <th className="px-4 py-3 border-r border-zinc-200 w-44">Vehicle No.</th>
                    <th className="px-4 py-3 border-r border-zinc-200">Details / Items</th>
                    <th className="px-4 py-3 w-32 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-zinc-800 font-mono text-[12px]">
                  {challans.map((row: any) => (
                    <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                      <td className="px-4 py-2.5 font-bold text-zinc-900 border-r border-zinc-200">{row.dc_number}</td>
                      <td className="px-4 py-2.5 font-sans border-r border-zinc-200">{row.dc_date}</td>
                      <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.cost_centre?.cost_centre || "-"}</td>
                      <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.client_name}</td>
                      <td className="px-4 py-2.5 border-r border-zinc-200 font-semibold">{row.vehicle_number || "-"}</td>
                      <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-[11px] text-zinc-500 max-w-[200px] truncate">
                        {(Array.isArray(row.items) ? row.items : []).map((it: any) => it?.description || it?.element_mark || it?.mark).filter(Boolean).join(", ") || "-"}
                      </td>
                      <td className="px-4 py-1.5 text-center font-sans">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold ${
                          row.status === "Converted to Invoice" ? "bg-zinc-100 text-zinc-500" : "bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 border border-blue-200"
                        }`}>{row.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* PRODUCT INVOICE DIALOG */}
      <Dialog open={invoiceOpen} onOpenChange={setInvoiceOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-zinc-500" />
              <span>Generate Product Invoice</span>
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Destination Cost Centre (Determines Project/Site)</label>
              <Select value={invCCId} onValueChange={handleInvoiceCCChange}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Select target cost center" />
                </SelectTrigger>
                <SelectContent>
                  {costCentres.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.cost_centre} ({c.cost_centre_id})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Customer Client</label>
              <Select value={invCustId} onValueChange={handleInvoiceCustomerChange}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Select client" />
                </SelectTrigger>
                <SelectContent>
                  {customers.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.customer_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Invoice Number</label>
              <Input placeholder="VME/26-27/001" value={invNo} onChange={(e) => setInvNo(e.target.value)} className="h-9" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Invoice Date</label>
              <Input type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Taxable Value (Basic Price)</label>
              <Input type="number" value={invTaxVal} onChange={(e) => setInvTaxVal(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">GST Rate (%)</label>
              <Select value={invGstRate} onValueChange={setInvGstRate}>
                <SelectTrigger className="h-9 font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="18">18%</SelectItem>
                  <SelectItem value="12">12%</SelectItem>
                  <SelectItem value="28">28%</SelectItem>
                  <SelectItem value="5">5%</SelectItem>
                  <SelectItem value="0">0%</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Place of Supply (State Code)</label>
              <Input maxLength={2} value={invStateCode} onChange={(e) => setInvStateCode(e.target.value)} className="h-9 font-mono" />
              <p className="text-[10px] text-zinc-500">{invStateCode.trim() === HOME_STATE_CODE ? "Tamil Nadu: CGST + SGST" : "Other state: IGST"}</p>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Freight & Transportation</label>
              <Input type="number" value={invFreight} onChange={(e) => setInvFreight(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">E-way Bill Reference</label>
              <Input placeholder="Enter eway bill no." value={invEway} onChange={(e) => setInvEway(e.target.value)} className="h-9 font-mono" />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setInvoiceOpen(false)}>Cancel</Button>
            <Button onClick={() => createInvoiceMut.mutate()} disabled={createInvoiceMut.isPending || !invNo || !invCustId}>Issue Invoice</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* RA BILL DIALOG */}
      <Dialog open={raOpen} onOpenChange={setRaOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-zinc-500" />
              <span>Record Project RA Milestone Bill</span>
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Linked Cost Centre</label>
              <Select value={raCCId} onValueChange={setRaCCId}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Select construction cost center" />
                </SelectTrigger>
                <SelectContent>
                  {costCentres.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.cost_centre} ({c.cost_centre_id})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Bill / Certificate No.</label>
              <Input placeholder="VME/RA/PROJ/01" value={raNo} onChange={(e) => setRaNo(e.target.value)} className="h-9" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Certification Date</label>
              <Input type="date" value={raDate} onChange={(e) => setRaDate(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Milestone Stage / Work Description</label>
              <Input placeholder="e.g. Casting & Erection of 1st floor Slab" value={raDesc} onChange={(e) => setRaDesc(e.target.value)} className="h-9" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Certified Basic Value</label>
              <Input type="number" value={raVal} onChange={(e) => setRaVal(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Works Contract GST (%)</label>
              <Select value={raGstRate} onValueChange={setRaGstRate}>
                <SelectTrigger className="h-9 font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="18">18% (Standard Works Contract)</SelectItem>
                  <SelectItem value="12">12% (Govt concessional if applicable)</SelectItem>
                  <SelectItem value="0">Exempt</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Retention Held Back (%)</label>
              <Input type="number" value={raRetentionPct} onChange={(e) => setRaRetentionPct(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Mobilization Advance Adjustment</label>
              <Input type="number" value={raAdvanceAdj} onChange={(e) => setRaAdvanceAdj(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Client TDS Deductions (Income Tax / GST TDS)</label>
              <Input type="number" value={raTdsClient} onChange={(e) => setRaTdsClient(e.target.value)} className="h-9 font-mono" />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setRaOpen(false)}>Cancel</Button>
            <Button onClick={() => createRAMut.mutate()} disabled={createRAMut.isPending || !raNo || !raCCId}>Record Bill</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DELIVERY CHALLAN DIALOG */}
      <Dialog open={challanOpen} onOpenChange={setChallanOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-zinc-500" />
              <span>Issue Delivery Challan</span>
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Destination Cost Centre</label>
              <Select value={chCCId} onValueChange={setChCCId}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Select target cost center" />
                </SelectTrigger>
                <SelectContent>
                  {costCentres.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.cost_centre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Challan Number</label>
              <Input placeholder="VME/DC/001" value={chNo} onChange={(e) => setChNo(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Date of Dispatch</label>
              <Input type="date" value={chDate} onChange={(e) => setChDate(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Recipient Name / Consignee</label>
              <Input placeholder="Consignee details" value={chRecipient} onChange={(e) => setChRecipient(e.target.value)} className="h-9" />
            </div>

            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Dispatch Address</label>
              <Input placeholder="Consignee delivery address" value={chAddress} onChange={(e) => setChAddress(e.target.value)} className="h-9" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Vehicle Number</label>
              <Input placeholder="TN-01-AB-1234" value={chVehicle} onChange={(e) => setChVehicle(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Driver Name / Details</label>
              <Input placeholder="Driver name" value={chDriver} onChange={(e) => setChDriver(e.target.value)} className="h-9" />
            </div>

            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Items & Quantities (One per line)</label>
              <textarea
                placeholder="e.g. Precast Column C1 - 2 Nos&#10;Precast Beam B3 - 4 Nos"
                value={chItemsText}
                onChange={(e) => setChItemsText(e.target.value)}
                className="w-full text-xs font-mono p-2 border border-zinc-200 rounded min-h-[80px]"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setChallanOpen(false)}>Cancel</Button>
            <Button onClick={() => createChallanMut.mutate()} disabled={createChallanMut.isPending || !chNo || !chCCId || !chRecipient || !chAddress || !chVehicle}>Issue Challan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
