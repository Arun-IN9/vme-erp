import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  Send,
  IndianRupee,
  FileText,
  Printer,
  Percent,
  Building2,
  CheckCircle2,
  Eye,
  CreditCard,
  Truck,
  Calendar,
  Layers,
  Sparkles,
  Receipt,
  FileSpreadsheet,
  Briefcase,
  ClipboardList,
} from "lucide-react";
import { fmtExactINR } from "@/lib/mock";
import { numberToIndianWords, fetchProductWorkOrders, ProductWorkOrder } from "@/lib/product-library";

export const Route = createFileRoute("/sales/invoices")({
  head: () => ({
    meta: [
      { title: "Sales Invoices & Proforma · VME Precast ERP" },
      { name: "description", content: "Create authentic Proforma Invoices with itemized BOQ, advance milestone billing, and GST compliance." },
      { property: "og:title", content: "Sales Invoices & Proforma · VME Precast ERP" },
      { property: "og:description", content: "Create authentic Proforma Invoices with itemized BOQ, advance milestone billing, and GST compliance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InvoicesPage,
});

export interface InvoiceLineItem {
  id: string;
  description: string;
  hsn_code: string;
  qty: number;
  unit: string;
  rate: number;
  amount: number;
}

const STATUSES = ["Draft", "Sent", "Accepted", "Cancelled"];
const PAY_STATUSES = ["Unpaid", "Partially Paid", "Paid"];
const INVOICE_TYPES = ["Proforma Invoice", "Tax Invoice"] as const;
type BillingMode = "FULL_ORDER" | "ADVANCE_CLAIM" | "BALANCE_DISPATCH" | "CUSTOM_MILESTONE";

const defaultBankDetails = {
  bank_name: "ICICI Bank",
  account_name: "VME PRECAST PRIVATE LIMITED",
  account_no: "000905032891",
  account_type: "Current Account",
  ifsc_code: "ICIC0000009",
  branch: "Nungambakkam Branch, Chennai",
};

const defaultSupplierDetails = {
  supplier_name: "VME Precast Products",
  supplier_address: "No 114, Shop No 5\nTS Krishna Nagar, Mugappair East,\nChennai\nTamil Nadu\nIndia - 600037",
  supplier_gstin: "33AATFV6546M1ZB",
  supplier_pan: "AATFV6546M",
};

const defaultPlantDetails = {
  plant_name: "VME Precast Products",
  plant_address: "No 124 Eriyur Road Vallam A Village\nSriperumbudur Taluk\nKanchipuram DT\nTamilnadu\nIndia - 602105",
  plant_gstin: "33AATFV6546M1ZB",
  plant_pan: "AATFV6546M",
};

function formatDateDMY(dStr?: string): string {
  if (!dStr) return "-";
  const dateObj = new Date(dStr);
  if (isNaN(dateObj.getTime())) return dStr;
  const day = String(dateObj.getDate()).padStart(2, "0");
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const year = dateObj.getFullYear();
  return `${day}-${month}-${year}`;
}

function formatPrintedDateTime(): string {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = String(d.getFullYear()).slice(-2);
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${day}-${month}-${year} ${hours}:${mins}`;
}

function derivePanFromGst(gst?: string): string {
  if (!gst) return "AABCS4985J";
  const trimmed = gst.trim().toUpperCase();
  if (trimmed.length >= 12) {
    return trimmed.substring(2, 12);
  }
  return trimmed || "AABCS4985J";
}

function numberToWordsIndian(num: number): string {
  if (num === 0) return "Rupees Zero Only";
  const single = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const double = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const formatGroup = (n: number) => {
    let s = "";
    if (n >= 100) {
      s += single[Math.floor(n / 100)] + " Hundred ";
      n %= 100;
    }
    if (n >= 20) {
      s += double[Math.floor(n / 10)] + " ";
      n %= 10;
    }
    if (n > 0) {
      s += single[n] + " ";
    }
    return s.trim();
  };

  let word = "";
  let n = Math.floor(num);

  if (n >= 10000000) {
    word += formatGroup(Math.floor(n / 10000000)) + " Crore ";
    n %= 10000000;
  }
  if (n >= 100000) {
    word += formatGroup(Math.floor(n / 100000)) + " Lakh ";
    n %= 100000;
  }
  if (n >= 1000) {
    word += formatGroup(Math.floor(n / 1000)) + " Thousand ";
    n %= 1000;
  }
  if (n > 0) {
    word += formatGroup(n) + " ";
  }

  const paisa = Math.round((num - Math.floor(num)) * 100);
  let paisaStr = "";
  if (paisa > 0) {
    paisaStr = ` and ${formatGroup(paisa)} Paise`;
  }

  return `Rupees ${word.trim()}${paisaStr} Only`;
}

const handlePrintInvoice = (inv: any) => {
  if (!inv) return;
  const logoUrl = typeof window !== "undefined" ? window.location.origin + "/vme-logo.png" : "/vme-logo.png";
  const isTaxInvoice = inv.invoice_type === "Tax Invoice";

  const printOrderNo = inv.work_order_no || inv.quote_no || inv.client_po_no || (isTaxInvoice ? "Thangaraj Architect Tank" : "800732");
  const printOrderDate = formatDateDMY(inv.client_po_date || inv.invoice_date || (isTaxInvoice ? "2026-04-28" : undefined));
  const printEwayBillNo = inv.eway_bill_no || "";
  const printInvoiceNo = inv.invoice_no || (isTaxInvoice ? "VMEPP/26-27/0775" : "VMEPP/26-27/PI050");
  const printInvoiceDate = formatDateDMY(inv.invoice_date || (isTaxInvoice ? "2026-09-12" : undefined));

  const supplierName = inv.supplier_name || defaultSupplierDetails.supplier_name;
  const supplierAddress = inv.supplier_address || defaultSupplierDetails.supplier_address;
  const supplierGstin = inv.supplier_gstin || defaultSupplierDetails.supplier_gstin;
  const supplierPan = inv.supplier_pan || defaultSupplierDetails.supplier_pan;

  const plantName = inv.dispatch_from_name || defaultPlantDetails.plant_name;
  const plantAddress = inv.dispatch_from_address || defaultPlantDetails.plant_address;
  const plantGstin = inv.dispatch_from_gstin || defaultPlantDetails.plant_gstin;
  const plantPan = inv.dispatch_from_pan || defaultPlantDetails.plant_pan;

  const printBuyerName = inv.customer_name || (isTaxInvoice ? "D Thangaraj" : "Sri balaji casting pvt ltd");
  const printBuyerAddress = inv.billing_address || inv.location || (isTaxInvoice ? "D R garden\nThindal\nErode\nTamil Nadu\nIndia - 638012" : "No.106, Jaganathapuram-II Group,\nAthipedu Village Ponneri taluk,\nTiruvallur\nTamil Nadu\nIndia - 600067");

  const printSupplyName = inv.project_title || inv.customer_name || (isTaxInvoice ? "D Thangaraj" : "Sri balaji casting pvt ltd");
  const printSupplyAddress = inv.shipping_address || inv.location || inv.billing_address || (isTaxInvoice ? "D R garden\nThindal\nErode\nTamil Nadu\nIndia - 638012" : "No.106, Jaganathapuram-II Group,\nAthipedu Village Ponneri taluk,\nTiruvallur\nTamil Nadu\nIndia - 600067");

  const printBuyerContact = inv.contact_person || "";
  const printSupplyContact = inv.contact_person || "";

  const printBuyerPhone = inv.phone || "";
  const printSupplyPhone = inv.phone || "";

  const printBuyerEmail = inv.email || "";
  const printSupplyEmail = inv.email || "";

  const printBuyerGSTIN = inv.customer_gstin || (isTaxInvoice ? "" : "33AABCS4985J1Z1");
  const printSupplyGSTIN = inv.customer_gstin || (isTaxInvoice ? "" : "33AABCS4985J1Z1");

  const printBuyerPAN = derivePanFromGst(inv.customer_gstin);
  const printSupplyPAN = derivePanFromGst(inv.customer_gstin);

  const items: InvoiceLineItem[] = inv.items && inv.items.length > 0 ? inv.items : (isTaxInvoice ? [
    {
      id: "item-tax-default",
      description: inv.project_title || "Precast Tank 21 KLD - 02 Nos",
      hsn_code: "68109100",
      qty: 2,
      unit: "ls",
      rate: Number(inv.taxable_amount ? Math.round(Number(inv.taxable_amount) / 2) : 120750),
      amount: Number(inv.taxable_amount || 241500),
    }
  ] : [
    {
      id: "item-default",
      description: inv.project_title || "Septic Tank - Precast - 12500 Litres",
      hsn_code: "68109100",
      qty: 1,
      unit: "Nos",
      rate: Number(inv.quotation_scope_total || inv.invoice_amount || 562500),
      amount: Number(inv.quotation_scope_total || inv.invoice_amount || 562500),
    }
  ]);

  const scopeTotal = items.reduce((s, it) => s + (Number(it.amount) || 0), 0);
  const isAdvanceClaim = !isTaxInvoice && inv.billing_mode !== "FULL_ORDER";
  const advancePct = inv.payment_percentage || 75;
  const advanceTaxable = isAdvanceClaim ? Math.round(scopeTotal * (advancePct / 100)) : scopeTotal;

  const isInterstate = Boolean(inv.is_interstate);
  const sgstAmount = isInterstate ? 0 : Math.round(advanceTaxable * 0.09);
  const cgstAmount = isInterstate ? 0 : Math.round(advanceTaxable * 0.09);
  const igstAmount = isInterstate ? Math.round(advanceTaxable * 0.18) : 0;
  const grandTotal = advanceTaxable + sgstAmount + cgstAmount + igstAmount;

  const rowsHtml = items.map((it, idx) => `
    <tr>
      <td style="text-align: center; vertical-align: top; padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${idx + 1}</td>
      <td style="vertical-align: top; padding: 4px 6px; border-right: 1px solid #000; border-bottom: 1px solid #000; font-weight: bold;">${it.description}</td>
      <td style="text-align: center; vertical-align: top; padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${it.hsn_code || "68109100"}</td>
      <td style="text-align: center; vertical-align: top; padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${it.unit || "Nos"}</td>
      <td style="text-align: right; vertical-align: top; padding: 4px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${it.qty}</td>
      <td style="text-align: right; vertical-align: top; padding: 4px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">₹ ${Number(it.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      <td style="text-align: right; vertical-align: top; padding: 4px 4px; border-bottom: 1px solid #000;">₹ ${Number(it.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
    </tr>
  `).join("");

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    window.print();
    return;
  }

  const titleText = isTaxInvoice ? "Tax Invoice" : "Proforma Invoice";

  let mainBodyContent = "";

  if (isTaxInvoice) {
    mainBodyContent = `
      <!-- 2. Main Continuous Bordered Box for TAX INVOICE -->
      <div style="width: 100%; border: 1.5px solid #000; box-sizing: border-box;">
        <!-- Title Banner -->
        <div style="text-align: center; font-weight: bold; font-size: 13.5px; letter-spacing: 0.5px; padding: 5px; border-bottom: 1px solid #000; text-transform: uppercase;">
          TAX INVOICE
        </div>

        <!-- Top Metadata (6 cols: OrderNo, val, OrderDate, val, Eway Bill No, val) -->
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
          <colgroup>
            <col style="width: 14%;" />
            <col style="width: 36%;" />
            <col style="width: 14%;" />
            <col style="width: 16%;" />
            <col style="width: 10%;" />
            <col style="width: 10%;" />
          </colgroup>
          <tbody>
            <tr>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">OrderNo</td>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printOrderNo}</td>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">OrderDate</td>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printOrderDate}</td>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Eway Bill No</td>
              <td style="font-weight: bold; padding: 3px 5px; border-bottom: 1px solid #000;">${printEwayBillNo}</td>
            </tr>
            <tr>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Invoice No</td>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printInvoiceNo}</td>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Invoice Date</td>
              <td colspan="3" style="font-weight: bold; padding: 3px 5px; border-bottom: 1px solid #000;">${printInvoiceDate}</td>
            </tr>
          </tbody>
        </table>

        <!-- 4-Box Address Grid (Supplier & Recipient on top row, Dispatch From & Ship To on bottom row) -->
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
          <colgroup>
            <col style="width: 50%;" />
            <col style="width: 50%;" />
          </colgroup>
          <tbody>
            <!-- Row 1 Headers -->
            <tr>
              <td style="font-weight: bold; padding: 3px 6px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Supplier</td>
              <td style="font-weight: bold; padding: 3px 6px; border-bottom: 1px solid #000;">Recipient</td>
            </tr>
            <!-- Row 1 Addresses -->
            <tr style="vertical-align: top;">
              <td style="padding: 4px 6px; border-right: 1px solid #000; border-bottom: 1px solid #000; line-height: 1.35; height: 105px;">
                <div style="font-weight: bold;">${supplierName}</div>
                <div style="white-space: pre-line;">${supplierAddress}</div>
                <div style="margin-top: 3px;">GSTIN - ${supplierGstin}</div>
                <div>PAN No. - ${supplierPan}</div>
              </td>
              <td style="padding: 4px 6px; border-bottom: 1px solid #000; line-height: 1.35; height: 105px;">
                <div style="font-weight: bold;">${printBuyerName}</div>
                <div style="white-space: pre-line;">${printBuyerAddress}</div>
                <div style="margin-top: 3px;">GSTIN - ${printBuyerGSTIN || "-"}</div>
                <div>PAN No. - ${printBuyerPAN || "-"}</div>
              </td>
            </tr>
            <!-- Row 2 Headers -->
            <tr>
              <td style="font-weight: bold; padding: 3px 6px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Dispatch From</td>
              <td style="font-weight: bold; padding: 3px 6px; border-bottom: 1px solid #000;">Ship To</td>
            </tr>
            <!-- Row 2 Addresses -->
            <tr style="vertical-align: top;">
              <td style="padding: 4px 6px; border-right: 1px solid #000; border-bottom: 1px solid #000; line-height: 1.35; height: 105px;">
                <div style="font-weight: bold;">${plantName}</div>
                <div style="white-space: pre-line;">${plantAddress}</div>
                <div style="margin-top: 3px;">GSTIN - ${plantGstin}</div>
                <div>PAN No. - ${plantPan}</div>
              </td>
              <td style="padding: 4px 6px; border-bottom: 1px solid #000; line-height: 1.35; height: 105px;">
                <div style="font-weight: bold;">${printSupplyName}</div>
                <div style="white-space: pre-line;">${printSupplyAddress}</div>
                <div style="margin-top: 3px;">GSTIN - ${printSupplyGSTIN || printBuyerGSTIN || "-"}</div>
                <div>PAN No. - ${printSupplyPAN || printBuyerPAN || "-"}</div>
              </td>
            </tr>
          </tbody>
        </table>

        <!-- 3. Items Table -->
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
          <colgroup>
            <col style="width: 6%;" />
            <col style="width: 44%;" />
            <col style="width: 13%;" />
            <col style="width: 7%;" />
            <col style="width: 7%;" />
            <col style="width: 11%;" />
            <col style="width: 12%;" />
          </colgroup>
          <tbody>
            <tr style="background-color: #b8dcf2 !important; font-weight: bold; text-align: center;">
              <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; background-color: #b8dcf2 !important;">S.No.</td>
              <td style="padding: 4px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000; text-align: center; background-color: #b8dcf2 !important;">Description</td>
              <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; background-color: #b8dcf2 !important;">HSN/SAC Code</td>
              <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; background-color: #b8dcf2 !important;">Unit</td>
              <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; text-align: right; background-color: #b8dcf2 !important;">Quantity</td>
              <td style="padding: 4px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000; text-align: right; background-color: #b8dcf2 !important;">Rate</td>
              <td style="padding: 4px 4px; border-bottom: 1px solid #000; text-align: right; background-color: #b8dcf2 !important;">Amount</td>
            </tr>

            ${rowsHtml}

            <!-- Sub Total & Taxes -->
            <tr>
              <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
              <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000; font-weight: bold;">Sub Total</td>
              <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000; font-weight: bold;">₹ ${scopeTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
            <tr>
              <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
              <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">SGST ${isInterstate ? '0.00' : '9.00'}%</td>
              <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000;">₹ ${sgstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
            <tr>
              <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
              <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">CGST ${isInterstate ? '0.00' : '9.00'}%</td>
              <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000;">₹ ${cgstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
            <tr>
              <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
              <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">IGST ${isInterstate ? '18.00' : '0.00'}%</td>
              <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000;">₹ ${igstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
            <tr style="font-weight: bold;">
              <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
              <td style="text-align: right; padding: 4px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000; font-weight: bold;">Grand Total</td>
              <td style="text-align: right; padding: 4px 4px; border-bottom: 1px solid #000; font-weight: bold;">₹ ${grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
          </tbody>
        </table>

        <!-- Amount in words & Signatory Layout -->
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
          <colgroup>
            <col style="width: 58%;" />
            <col style="width: 42%;" />
          </colgroup>
          <tbody>
            <tr>
              <td style="font-weight: bold; padding: 4px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Amount in Words</td>
              <td style="font-weight: bold; padding: 4px 5px; border-bottom: 1px solid #000; text-align: right;">Grand Total: ₹ ${grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
            <tr style="vertical-align: top;">
              <td style="padding: 6px 8px; border-right: 1px solid #000; font-size: 10px;">
                <div style="font-weight: bold; margin-bottom: 12px; font-size: 10.5px;">${numberToWordsIndian(grandTotal)}</div>
                <div style="margin-top: 14px; font-size: 9.5px; color: #222; line-height: 1.35;">Declaration: We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</div>
              </td>
              <td style="padding: 6px 8px; text-align: center; position: relative; font-size: 10px;">
                <div style="font-weight: bold; text-align: right;">For VME Precast Products</div>
                <div style="height: 52px;"></div>
                <div style="font-weight: bold; border-top: 1px dashed #666; display: inline-block; padding-top: 2px; width: 80%;">Authorised Signatory</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  } else {
    mainBodyContent = `
      <!-- 2. Main Continuous Bordered Box for PROFORMA INVOICE -->
      <div style="width: 100%; border: 1.5px solid #000; box-sizing: border-box;">
        <!-- Title Banner -->
        <div style="text-align: center; font-weight: bold; font-size: 13.5px; letter-spacing: 0.5px; padding: 5px; border-bottom: 1px solid #000; text-transform: uppercase;">
          PROFORMA INVOICE
        </div>

        <!-- Top Metadata (4 cols: 14% / 36% / 14% / 36%) -->
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
          <colgroup>
            <col style="width: 14%;" />
            <col style="width: 36%;" />
            <col style="width: 14%;" />
            <col style="width: 36%;" />
          </colgroup>
          <tbody>
            <tr>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">OrderNo</td>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printOrderNo}</td>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">OrderDate</td>
              <td style="font-weight: bold; padding: 3px 5px; border-bottom: 1px solid #000;">${printOrderDate}</td>
            </tr>
            <tr>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Invoice No</td>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printInvoiceNo}</td>
              <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Invoice Date</td>
              <td style="font-weight: bold; padding: 3px 5px; border-bottom: 1px solid #000;">${printInvoiceDate}</td>
            </tr>
          </tbody>
        </table>

        <!-- Buyer & Place of Supply / Work (50%/50% split with 14%/36%/14%/36% equal column alignment) -->
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
          <colgroup>
            <col style="width: 14%;" />
            <col style="width: 36%;" />
            <col style="width: 14%;" />
            <col style="width: 36%;" />
          </colgroup>
          <tbody>
            <tr>
              <td colspan="2" style="width: 50%; text-align: center; font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Buyer</td>
              <td colspan="2" style="width: 50%; text-align: center; font-weight: bold; padding: 3px 5px; border-bottom: 1px solid #000;">Place of Supply/Work</td>
            </tr>
            <tr style="vertical-align: top;">
              <td colspan="2" style="width: 50%; padding: 4px 6px; border-right: 1px solid #000; border-bottom: 1px solid #000; line-height: 1.35; height: 85px;">
                <div style="font-weight: bold;">${printBuyerName}</div>
                <div style="white-space: pre-line;">${printBuyerAddress}</div>
              </td>
              <td colspan="2" style="width: 50%; padding: 4px 6px; border-bottom: 1px solid #000; line-height: 1.35; height: 85px;">
                <div style="font-weight: bold;">${printSupplyName}</div>
                <div style="white-space: pre-line;">${printSupplyAddress}</div>
              </td>
            </tr>
            <tr>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Contact Person</td>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printBuyerContact}</td>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Contact Person</td>
              <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printSupplyContact}</td>
            </tr>
            <tr>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Contact No</td>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printBuyerPhone}</td>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Contact No</td>
              <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printSupplyPhone}</td>
            </tr>
            <tr>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Email Id</td>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printBuyerEmail}</td>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Email Id</td>
              <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printSupplyEmail}</td>
            </tr>
            <tr>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">GSTIN</td>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printBuyerGSTIN}</td>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">GSTIN</td>
              <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printSupplyGSTIN}</td>
            </tr>
            <tr>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">PAN Number</td>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printBuyerPAN}</td>
              <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">PAN Number</td>
              <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printSupplyPAN}</td>
            </tr>
          </tbody>
        </table>

        <!-- 3. Items Table -->
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
          <colgroup>
            <col style="width: 6%;" />
            <col style="width: 44%;" />
            <col style="width: 13%;" />
            <col style="width: 7%;" />
            <col style="width: 7%;" />
            <col style="width: 11%;" />
            <col style="width: 12%;" />
          </colgroup>
          <tbody>
            <tr style="background-color: #b8dcf2 !important; font-weight: bold; text-align: center;">
              <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; background-color: #b8dcf2 !important;">S.No.</td>
              <td style="padding: 4px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000; text-align: center; background-color: #b8dcf2 !important;">Description</td>
              <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; background-color: #b8dcf2 !important;">HSN/SAC Code</td>
              <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; background-color: #b8dcf2 !important;">Unit</td>
              <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; text-align: right; background-color: #b8dcf2 !important;">Quantity</td>
              <td style="padding: 4px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000; text-align: right; background-color: #b8dcf2 !important;">Rate</td>
              <td style="padding: 4px 4px; border-bottom: 1px solid #000; text-align: right; background-color: #b8dcf2 !important;">Amount</td>
            </tr>

            ${rowsHtml}

            <!-- Sub Total & Taxes -->
            <tr>
              <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
              <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000; font-weight: bold;">Sub Total</td>
              <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000; font-weight: bold;">₹ ${scopeTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
            ${isAdvanceClaim ? `
              <tr>
                <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
                <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000; font-weight: bold;">${advancePct}% Advance</td>
                <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000; font-weight: bold;">₹ ${advanceTaxable.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>
            ` : ''}
            <tr>
              <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
              <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">SGST ${isInterstate ? '0.00' : '9.00'}%</td>
              <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000;">₹ ${sgstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
            <tr>
              <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
              <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">CGST ${isInterstate ? '0.00' : '9.00'}%</td>
              <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000;">₹ ${cgstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
            <tr>
              <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
              <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">IGST ${isInterstate ? '18.00' : '0.00'}%</td>
              <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000;">₹ ${igstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
            <tr style="font-weight: bold;">
              <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
              <td style="text-align: right; padding: 4px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000; font-weight: bold;">Grand Total</td>
              <td style="text-align: right; padding: 4px 4px; border-bottom: 1px solid #000; font-weight: bold;">₹ ${grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
          </tbody>
        </table>

        <!-- Amount in words -->
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
          <colgroup>
            <col style="width: 18%;" />
            <col style="width: 82%;" />
          </colgroup>
          <tbody>
            <tr>
              <td style="font-weight: bold; padding: 4px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Amount in Words</td>
              <td style="font-weight: bold; padding: 4px 5px; border-bottom: 1px solid #000;">${numberToWordsIndian(grandTotal)}</td>
            </tr>
          </tbody>
        </table>

        <!-- Bank Details, Terms & Signatures Inside Bordered Container -->
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10px;">
          <colgroup>
            <col style="width: 58%;" />
            <col style="width: 42%;" />
          </colgroup>
          <tbody>
            <tr style="vertical-align: top;">
              <td style="padding: 6px 8px; border-right: 1px solid #000;">
                <div style="font-weight: bold; text-decoration: underline; margin-bottom: 3px;">Bank Details for Wire Transfer (RTGS / NEFT / IMPS):</div>
                <div><strong>Bank:</strong> ${inv.bank_name || defaultBankDetails.bank_name} &nbsp;|&nbsp; <strong>Branch:</strong> ${inv.branch || defaultBankDetails.branch}</div>
                <div><strong>A/C Name:</strong> ${inv.account_name || defaultBankDetails.account_name}</div>
                <div><strong>A/C No:</strong> <span style="font-family: monospace; font-weight: bold;">${inv.account_no || defaultBankDetails.account_no}</span> &nbsp;|&nbsp; <strong>IFSC:</strong> <span style="font-family: monospace; font-weight: bold;">${inv.ifsc_code || defaultBankDetails.ifsc_code}</span></div>
                <div style="margin-top: 6px; font-weight: bold; text-decoration: underline;">Commercial Terms & Conditions:</div>
                <div style="font-size: 9.5px; color: #333;">1. ${inv.payment_terms_label || "75% Advance with Order, balance before dispatch."}</div>
                <div style="font-size: 9.5px; color: #333;">2. ${inv.terms_delivery || "Delivery within 25 Working Days from receipt of advance."}</div>
                <div style="font-size: 9.5px; color: #333;">3. ${inv.terms_validity || "Validity: 30 Days from date of Proforma Invoice."}</div>
              </td>
              <td style="padding: 6px 8px; text-align: center; position: relative;">
                <div style="font-weight: bold; text-align: right;">For VME Precast Products</div>
                <div style="height: 48px;"></div>
                <div style="font-weight: bold; border-top: 1px dashed #666; display: inline-block; padding-top: 2px; width: 80%;">Authorised Signatory</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  }

  doc.open();
  doc.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${titleText} - ${printInvoiceNo}</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 8mm 10mm 8mm 10mm;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
            margin: 0;
            padding: 0;
            color: #000000;
            background: #ffffff;
            font-size: 10.5px;
            line-height: 1.3;
          }
          table {
            width: 100%;
            border-collapse: collapse;
          }
        </style>
      </head>
      <body>
        <div style="width: 100%; max-width: 720px; margin: 0 auto;">
          <!-- 1. Header -->
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;">
            <tbody>
              <tr>
                <td style="width: 25%; vertical-align: top; padding: 0;">
                  <img src="${logoUrl}" alt="VME Precast" style="max-height: 52px; width: auto;" />
                </td>
                <td style="width: 45%; vertical-align: top; padding: 0 8px; line-height: 1.35;">
                  <div style="font-weight: bold; font-size: 12.5px;">VME Precast Products</div>
                  <div>No 114, Shop No 5</div>
                  <div>TS Krishna Nagar, Mugappair East,</div>
                  <div>Chennai - 600037</div>
                  <div>Tamil Nadu</div>
                </td>
                <td style="width: 30%; vertical-align: top; padding: 0; line-height: 1.4;">
                  <div>Contact Number :</div>
                  <div style="height: 14px;"></div>
                  <div>Pan No : AATFV6546M</div>
                  <div>GSTIN : 33AATFV6546M1ZB</div>
                </td>
              </tr>
            </tbody>
          </table>

          ${mainBodyContent}

          <!-- Footnote -->
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: 9.5px; margin-top: 6px; padding: 0 4px;">
            <span style="margin: 0 auto; padding-left: 120px;">Page : 1 / 1</span>
            <span>Printed on: ${formatPrintedDateTime()}</span>
          </div>
        </div>
      </body>
    </html>
  `);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, 2000);
  }, 250);
};

const emptyForm = {
  id: "",
  invoice_no: "",
  invoice_type: "Proforma Invoice" as "Proforma Invoice" | "Tax Invoice",
  work_order_id: "",
  work_order_no: "",
  quote_id: "",
  quote_no: "",
  client_po_no: "",
  client_po_date: "",
  customer_name: "",
  customer_gstin: "",
  billing_address: "",
  shipping_address: "",
  place_of_supply: "33 - Tamil Nadu",
  contact_person: "",
  phone: "",
  email: "",
  location: "",
  project_title: "",
  invoice_date: new Date().toISOString().slice(0, 10),
  due_date: "",
  // Tax Invoice specific fields
  eway_bill_no: "",
  dispatch_from_name: defaultPlantDetails.plant_name,
  dispatch_from_address: defaultPlantDetails.plant_address,
  dispatch_from_gstin: defaultPlantDetails.plant_gstin,
  dispatch_from_pan: defaultPlantDetails.plant_pan,
  supplier_name: defaultSupplierDetails.supplier_name,
  supplier_address: defaultSupplierDetails.supplier_address,
  supplier_gstin: defaultSupplierDetails.supplier_gstin,
  supplier_pan: defaultSupplierDetails.supplier_pan,
  // Billing Scope Mode
  billing_mode: "ADVANCE_CLAIM" as BillingMode,
  payment_percentage: 75,
  payment_terms_label: "75% Advance along with Work Order, balance 25% on readiness/dispatch",
  terms_delivery: "25 Working Days from receipt of advance and drawing approval",
  terms_validity: "30 Days from date of Proforma Invoice",
  // Itemized BOQ items
  items: [] as InvoiceLineItem[],
  // Financials
  quotation_scope_total: 0,
  taxable_amount: 0,
  tax_percent: 18,
  cgst_amount: 0,
  sgst_amount: 0,
  igst_amount: 0,
  is_interstate: false,
  total_amount: 0,
  amount_received: 0,
  sent_on: "",
  paid_on: "",
  status: "Draft",
  payment_status: "Unpaid",
  notes: "",
  bank_name: defaultBankDetails.bank_name,
  account_name: defaultBankDetails.account_name,
  account_no: defaultBankDetails.account_no,
  ifsc_code: defaultBankDetails.ifsc_code,
  branch: defaultBankDetails.branch,
};

function derivePaymentStatus(total: number, received: number) {
  if (received <= 0) return "Unpaid";
  if (received >= total) return "Paid";
  return "Partially Paid";
}

function InvoicesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewRow, setPreviewRow] = useState<any>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [search, setSearch] = useState("");
  const [payFilter, setPayFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");

  const { data = [], isLoading } = useQuery({
    queryKey: ["sales_invoices"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("sales_invoices")
        .select("*")
        .order("invoice_date", { ascending: false });
      if (error) throw error;
      return (data as any[]).map((r) => {
        let meta: any = {};
        const rawNotes = r.notes || "";
        if (typeof rawNotes === "string" && rawNotes.trim().startsWith("{")) {
          try {
            meta = JSON.parse(rawNotes);
          } catch { }
        }
        return {
          ...r,
          user_notes: meta.user_notes !== undefined ? meta.user_notes : rawNotes,
          invoice_type: meta.invoice_type || (r.invoice_no?.startsWith("PI-") || r.invoice_no?.startsWith("PI/") ? "Proforma Invoice" : "Tax Invoice"),
          work_order_id: meta.work_order_id || r.work_order_id || "",
          work_order_no: meta.work_order_no || r.work_order_no || "",
          quote_id: meta.quote_id || r.quote_id || "",
          quote_no: meta.quote_no || "",
          client_po_no: meta.client_po_no || "",
          client_po_date: meta.client_po_date || "",
          customer_gstin: meta.customer_gstin || "",
          billing_address: meta.billing_address || "",
          shipping_address: meta.shipping_address || "",
          place_of_supply: meta.place_of_supply || "33 - Tamil Nadu",
          contact_person: meta.contact_person || "",
          phone: meta.phone || "",
          email: meta.email || "",
          location: meta.location || "",
          project_title: meta.project_title || "",
          eway_bill_no: meta.eway_bill_no || "",
          dispatch_from_name: meta.dispatch_from_name || defaultPlantDetails.plant_name,
          dispatch_from_address: meta.dispatch_from_address || defaultPlantDetails.plant_address,
          dispatch_from_gstin: meta.dispatch_from_gstin || defaultPlantDetails.plant_gstin,
          dispatch_from_pan: meta.dispatch_from_pan || defaultPlantDetails.plant_pan,
          supplier_name: meta.supplier_name || defaultSupplierDetails.supplier_name,
          supplier_address: meta.supplier_address || defaultSupplierDetails.supplier_address,
          supplier_gstin: meta.supplier_gstin || defaultSupplierDetails.supplier_gstin,
          supplier_pan: meta.supplier_pan || defaultSupplierDetails.supplier_pan,
          billing_mode: meta.billing_mode || (meta.payment_percentage && meta.payment_percentage < 100 ? "ADVANCE_CLAIM" : "FULL_ORDER"),
          payment_percentage: meta.payment_percentage || 100,
          payment_terms_label: meta.payment_terms_label || "75% Advance with Order, balance before dispatch",
          terms_delivery: meta.terms_delivery || "25 Working Days from receipt of advance",
          terms_validity: meta.terms_validity || "30 Days from date of PI",
          items: meta.items || [],
          quotation_scope_total: meta.quotation_scope_total || Number(r.invoice_amount || 0),
          is_interstate: meta.is_interstate || false,
          cgst_amount: meta.cgst_amount || Math.round(Number(r.tax_amount || 0) / 2),
          sgst_amount: meta.sgst_amount || Math.round(Number(r.tax_amount || 0) / 2),
          igst_amount: meta.igst_amount || 0,
          bank_name: meta.bank_name || defaultBankDetails.bank_name,
          account_name: meta.account_name || defaultBankDetails.account_name,
          account_no: meta.account_no || defaultBankDetails.account_no,
          ifsc_code: meta.ifsc_code || defaultBankDetails.ifsc_code,
          branch: meta.branch || defaultBankDetails.branch,
        };
      });
    },
  });

  // Proforma and Tax invoices are raised to customers, so only Sales Orders can be linked
  // (Purchase, Labour Work and Service Orders share the work_orders table but are vendor-side).
  const { data: workOrders = [] } = useQuery({
    queryKey: ["sales_orders_for_invoices"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("work_orders")
          .select("*, project:project_master(*), contractor:subcontractor_master(*), supplier:site_daily_suppliers(*), lines:work_order_lines(*)")
          .or("wo_type.eq.Sales Order,wo_type.eq.sales_order,wo_type.ilike.%sales%")
          .order("created_at", { ascending: false });

        if (!error && data && data.length > 0) {
          return data.map((wo: any) => {
            // Sales Orders keep the customer in their remarks JSON (client_name_override)
            let meta: any = {};
            try {
              meta = typeof wo.remarks === "string" && wo.remarks.trim().startsWith("{") ? JSON.parse(wo.remarks) : {};
            } catch {
              meta = {};
            }
            const rawParty = wo.supplier || wo.contractor;
            const partyName = meta.client_name_override || rawParty?.company_name || rawParty?.name || rawParty?.contractor_name || "";
            const partyGst = rawParty?.gst || rawParty?.gst_details || rawParty?.gstin || "";
            const partyContact = rawParty?.contact_person || rawParty?.contactPerson || wo.billing_contact || wo.vendor_contact || "";
            const partyPhone = rawParty?.mobile || rawParty?.phone || "";
            const partyEmail = rawParty?.email || "";
            const partyAddress = rawParty?.address || wo.billing_address || wo.delivery_address || "";
            const projectName = wo.project?.project_name || (wo.project_id ? `Project ${wo.project_id}` : "");

            return {
              ...wo,
              partyName,
              partyGst,
              partyContact,
              partyPhone,
              partyEmail,
              partyAddress,
              projectName,
              totalValue: Number(wo.total_estimated_value || wo.total_amount || 0),
            };
          });
        }
      } catch (e) {
        console.warn("Could not query sales orders:", e);
      }

      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem("vme_labour_work_orders_cache_v1");
        } catch { }
      }

      return [];
    },
  });

  const rows = useMemo(
    () =>
      data.filter((r) => {
        const okP = payFilter === "all" || r.payment_status === payFilter;
        const okT = typeFilter === "all" || r.invoice_type === typeFilter;
        const q = search.trim().toLowerCase();
        const okQ =
          !q ||
          [r.invoice_no, r.customer_name, r.work_order_no, r.quote_no, r.project_title, r.client_po_no]
            .filter(Boolean)
            .some((v: string) => v.toLowerCase().includes(q));
        return okP && okT && okQ;
      }),
    [data, search, payFilter, typeFilter],
  );

  const totals = useMemo(() => {
    const invoiced = data.reduce((s, r) => s + Number(r.total_amount || 0), 0);
    const received = data.reduce((s, r) => s + Number(r.amount_received || 0), 0);
    return {
      count: data.length,
      proformaCount: data.filter((r) => r.invoice_type === "Proforma Invoice").length,
      taxInvoiceCount: data.filter((r) => r.invoice_type === "Tax Invoice").length,
      sent: data.filter((r) => r.sent_on).length,
      pendingToSend: data.filter((r) => !r.sent_on && r.status !== "Cancelled").length,
      paid: data.filter((r) => r.payment_status === "Paid").length,
      unpaid: data.filter((r) => r.payment_status !== "Paid" && r.status !== "Cancelled").length,
      invoiced,
      received,
      outstanding: invoiced - received,
    };
  }, [data]);

  // Recalculate invoice totals from items and billing mode
  function computeTotals(
    items: InvoiceLineItem[],
    billingMode: BillingMode,
    pct: number,
    taxPct: number,
    isInterstate: boolean,
  ) {
    const scopeTotal = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    let taxable = scopeTotal;

    if (billingMode === "ADVANCE_CLAIM") {
      taxable = Math.round(scopeTotal * (pct / 100));
    } else if (billingMode === "BALANCE_DISPATCH") {
      taxable = Math.round(scopeTotal * ((100 - pct) / 100));
    } else if (billingMode === "CUSTOM_MILESTONE") {
      taxable = Math.round(scopeTotal * (pct / 100));
    } else {
      // FULL_ORDER
      taxable = scopeTotal;
    }

    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    if (isInterstate) {
      igst = Math.round(taxable * (taxPct / 100));
    } else {
      cgst = Math.round(taxable * (taxPct / 200));
      sgst = Math.round(taxable * (taxPct / 200));
    }

    const total = taxable + cgst + sgst + igst;

    return {
      scopeTotal,
      taxable,
      cgst,
      sgst,
      igst,
      taxAmount: isInterstate ? igst : cgst + sgst,
      total,
    };
  }

  function openNew(type: "Proforma Invoice" | "Tax Invoice" = "Proforma Invoice") {
    const isTax = type === "Tax Invoice";
    const count = data.filter((d: any) => d.invoice_type === type).length + 1;
    const year = new Date().getFullYear();
    const nextNo = isTax
      ? `VMEPP/${year}-${String(year + 1).slice(-2)}/${String(count).padStart(4, "0")}`
      : `VMEPP/${year}-${String(year + 1).slice(-2)}/PI${String(count).padStart(3, "0")}`;

    const defaultItems: InvoiceLineItem[] = isTax
      ? [
        {
          id: `item-${Date.now()}-1`,
          description: "Precast Tank 21 KLD - 02 Nos",
          hsn_code: "68109100",
          qty: 2,
          unit: "ls",
          rate: 120750,
          amount: 241500,
        },
      ]
      : [
        {
          id: `item-${Date.now()}-1`,
          description: "Septic Tank - Precast - 12500 Litres",
          hsn_code: "68109100",
          qty: 3,
          unit: "Nos",
          rate: 187500,
          amount: 562500,
        },
      ];

    const initialMode: BillingMode = isTax ? "FULL_ORDER" : "ADVANCE_CLAIM";
    const initialPct = isTax ? 100 : 75;
    const initialTotals = computeTotals(defaultItems, initialMode, initialPct, 18, false);

    setForm({
      ...emptyForm,
      invoice_no: nextNo,
      invoice_type: type,
      invoice_date: new Date().toISOString().slice(0, 10),
      billing_mode: initialMode,
      payment_percentage: initialPct,
      payment_terms_label: isTax ? "100% On Delivery / Dispatch" : "75% Advance with Order, balance before dispatch",
      eway_bill_no: "",
      dispatch_from_address: defaultPlantDetails.plant_address,
      items: defaultItems,
      quotation_scope_total: initialTotals.scopeTotal,
      taxable_amount: initialTotals.taxable,
      tax_percent: 18,
      cgst_amount: initialTotals.cgst,
      sgst_amount: initialTotals.sgst,
      igst_amount: initialTotals.igst,
      total_amount: initialTotals.total,
    });
    setOpen(true);
  }

  function handleSelectWorkOrder(woId: string) {
    if (woId === "none" || !woId) {
      setForm((prev) => ({
        ...prev,
        work_order_id: "",
        work_order_no: "",
        quote_id: "",
        quote_no: "",
        items: [
          {
            id: `item-${Date.now()}`,
            description: "Precast Concrete Structure Supply",
            hsn_code: "68109910",
            qty: 1,
            unit: "Sets",
            rate: 0,
            amount: 0,
          },
        ],
        quotation_scope_total: 0,
        taxable_amount: 0,
        cgst_amount: 0,
        sgst_amount: 0,
        igst_amount: 0,
        total_amount: 0,
      }));
      return;
    }

    const wo = workOrders.find((x: any) => x.id === woId || x.wo_number === woId);
    if (!wo) return;

    // Generate accurate itemized BOQ lines from the selected Work Order / Purchase Order
    const rawLines = wo.lines || [];
    let newItems: InvoiceLineItem[] = [];

    if (rawLines.length > 0) {
      newItems = rawLines.map((line: any, idx: number) => {
        const qtyVal = Number(line.estimated_qty || line.qty || 1);
        const rateVal = Number(line.rate || 0);
        const amtVal = Number(line.estimated_value || (qtyVal * rateVal));
        return {
          id: `item-${Date.now()}-${idx + 1}`,
          description: line.work_type_name || line.description || `${wo.wo_type || "Order"} Scope (${wo.wo_number})`,
          hsn_code: line.hsn_code || "68109910",
          qty: qtyVal,
          unit: line.uom || "Nos",
          rate: rateVal,
          amount: amtVal,
        };
      });
    } else {
      const orderTotal = Number(wo.totalValue || wo.total_estimated_value || wo.total_amount || 150000);
      newItems.push({
        id: `item-${Date.now()}-1`,
        description: `${wo.wo_type || "Work Order"} Scope - ${wo.wo_number || "Order"} (${wo.projectName || "Precast Site"})`,
        hsn_code: "68109910",
        qty: 1,
        unit: "Sets",
        rate: orderTotal,
        amount: orderTotal,
      });
    }

    const calc = computeTotals(
      newItems,
      form.billing_mode,
      form.payment_percentage || 75,
      form.tax_percent || 18,
      form.is_interstate,
    );

    setForm((prev) => ({
      ...prev,
      work_order_id: wo.id,
      work_order_no: wo.wo_number,
      quote_no: wo.wo_number,
      client_po_no: wo.ref_no || prev.client_po_no,
      customer_name: wo.partyName || prev.customer_name,
      customer_gstin: wo.partyGst || prev.customer_gstin,
      contact_person: wo.partyContact || prev.contact_person,
      phone: wo.partyPhone || prev.phone,
      email: wo.partyEmail || prev.email,
      location: wo.partyAddress || prev.location,
      billing_address: wo.billing_address || wo.partyAddress || prev.billing_address,
      shipping_address: wo.delivery_address || wo.billing_address || wo.partyAddress || prev.shipping_address,
      project_title: wo.projectName || prev.project_title,
      items: newItems,
      quotation_scope_total: calc.scopeTotal,
      taxable_amount: calc.taxable,
      tax_percent: 18,
      cgst_amount: calc.cgst,
      sgst_amount: calc.sgst,
      igst_amount: calc.igst,
      total_amount: calc.total,
      payment_terms_label: wo.payment_terms_type_1 ? `${wo.payment_terms_value_1 || 75}${wo.payment_terms_unit_1 || "%"} ${wo.payment_terms_type_1}, balance ${wo.payment_terms_value_2 || 25}${wo.payment_terms_unit_2 || "%"} ${wo.payment_terms_type_2}` : "75% Advance with Order, balance before dispatch",
      terms_delivery: wo.delivery_terms || "25 Working Days from receipt of advance and drawing approval",
      terms_validity: "30 Days from date of Proforma Invoice",
      notes: `${form.invoice_type} for ${form.billing_mode === "FULL_ORDER" ? "Full Order" : `${form.payment_percentage}% Advance Payment`} against ${wo.wo_type || "Work Order"} #${wo.wo_number}`,
    }));
  }

  function handleLineItemChange(index: number, field: keyof InvoiceLineItem, val: any) {
    const nextItems = [...form.items];
    const item = { ...nextItems[index], [field]: val };

    if (field === "qty" || field === "rate") {
      const q = field === "qty" ? parseFloat(val) || 0 : item.qty;
      const r = field === "rate" ? parseFloat(val) || 0 : item.rate;
      item.amount = Math.round(q * r);
    }

    nextItems[index] = item;
    const calc = computeTotals(
      nextItems,
      form.billing_mode,
      form.payment_percentage,
      form.tax_percent,
      form.is_interstate,
    );

    setForm((prev) => ({
      ...prev,
      items: nextItems,
      quotation_scope_total: calc.scopeTotal,
      taxable_amount: calc.taxable,
      cgst_amount: calc.cgst,
      sgst_amount: calc.sgst,
      igst_amount: calc.igst,
      total_amount: calc.total,
    }));
  }

  function handleAddLineItem() {
    const newItem: InvoiceLineItem = {
      id: `item-${Date.now()}`,
      description: "",
      hsn_code: form.invoice_type === "Tax Invoice" ? "68109100" : "68109910",
      qty: 1,
      unit: form.invoice_type === "Tax Invoice" ? "ls" : "Nos",
      rate: 0,
      amount: 0,
    };
    const nextItems = [...form.items, newItem];
    const calc = computeTotals(
      nextItems,
      form.billing_mode,
      form.payment_percentage,
      form.tax_percent,
      form.is_interstate,
    );

    setForm((prev) => ({
      ...prev,
      items: nextItems,
      quotation_scope_total: calc.scopeTotal,
      taxable_amount: calc.taxable,
      cgst_amount: calc.cgst,
      sgst_amount: calc.sgst,
      igst_amount: calc.igst,
      total_amount: calc.total,
    }));
  }

  function handleRemoveLineItem(index: number) {
    if (form.items.length <= 1) {
      toast.error("At least one line item is required");
      return;
    }
    const nextItems = form.items.filter((_, i) => i !== index);
    const calc = computeTotals(
      nextItems,
      form.billing_mode,
      form.payment_percentage,
      form.tax_percent,
      form.is_interstate,
    );

    setForm((prev) => ({
      ...prev,
      items: nextItems,
      quotation_scope_total: calc.scopeTotal,
      taxable_amount: calc.taxable,
      cgst_amount: calc.cgst,
      sgst_amount: calc.sgst,
      igst_amount: calc.igst,
      total_amount: calc.total,
    }));
  }

  function handleBillingModeChange(mode: BillingMode, pct: number = 75) {
    const calc = computeTotals(
      form.items,
      mode,
      pct,
      form.tax_percent,
      form.is_interstate,
    );

    let label = form.payment_terms_label;
    if (mode === "ADVANCE_CLAIM") {
      label = `${pct}% Advance along with Work Order, balance ${100 - pct}% on readiness/dispatch`;
    } else if (mode === "BALANCE_DISPATCH") {
      label = `Balance ${100 - pct}% payment on readiness of goods for dispatch`;
    } else if (mode === "FULL_ORDER") {
      label = `100% Full Order Value Payment`;
    }

    setForm((prev) => ({
      ...prev,
      billing_mode: mode,
      payment_percentage: pct,
      payment_terms_label: label,
      quotation_scope_total: calc.scopeTotal,
      taxable_amount: calc.taxable,
      cgst_amount: calc.cgst,
      sgst_amount: calc.sgst,
      igst_amount: calc.igst,
      total_amount: calc.total,
      notes: `${form.invoice_type} for ${mode === "FULL_ORDER" ? "Full Order" : `${pct}% Advance Payment`} against Quotation #${prev.quote_no || "DIRECT"}`,
    }));
  }

  function openEdit(row: any) {
    const isTax = row.invoice_type === "Tax Invoice";
    const items = row.items && row.items.length > 0 ? row.items : [
      {
        id: `item-1`,
        description: row.project_title || (isTax ? "Precast Tank 21 KLD - 02 Nos" : "Precast Concrete Structure Supply"),
        hsn_code: isTax ? "68109100" : "68109910",
        qty: 1,
        unit: isTax ? "ls" : "Sets",
        rate: Number(row.quotation_base_amount || row.invoice_amount || 0),
        amount: Number(row.quotation_base_amount || row.invoice_amount || 0),
      },
    ];

    setForm({
      id: row.id,
      invoice_no: row.invoice_no ?? "",
      invoice_type: row.invoice_type || "Proforma Invoice",
      work_order_id: row.work_order_id ?? "",
      work_order_no: row.work_order_no ?? "",
      quote_id: row.quote_id ?? "",
      quote_no: row.quote_no ?? "",
      client_po_no: row.client_po_no ?? "",
      client_po_date: row.client_po_date ?? "",
      customer_name: row.customer_name ?? "",
      customer_gstin: row.customer_gstin ?? "",
      billing_address: row.billing_address ?? row.location ?? "",
      shipping_address: row.shipping_address ?? row.location ?? "",
      place_of_supply: row.place_of_supply ?? "33 - Tamil Nadu",
      contact_person: row.contact_person ?? "",
      phone: row.phone ?? "",
      email: row.email ?? "",
      location: row.location ?? "",
      project_title: row.project_title ?? "",
      invoice_date: row.invoice_date ?? "",
      due_date: row.due_date ?? "",
      eway_bill_no: row.eway_bill_no ?? "",
      dispatch_from_name: row.dispatch_from_name || defaultPlantDetails.plant_name,
      dispatch_from_address: row.dispatch_from_address || defaultPlantDetails.plant_address,
      dispatch_from_gstin: row.dispatch_from_gstin || defaultPlantDetails.plant_gstin,
      dispatch_from_pan: row.dispatch_from_pan || defaultPlantDetails.plant_pan,
      supplier_name: row.supplier_name || defaultSupplierDetails.supplier_name,
      supplier_address: row.supplier_address || defaultSupplierDetails.supplier_address,
      supplier_gstin: row.supplier_gstin || defaultSupplierDetails.supplier_gstin,
      supplier_pan: row.supplier_pan || defaultSupplierDetails.supplier_pan,
      billing_mode: row.billing_mode ?? (isTax ? "FULL_ORDER" : "ADVANCE_CLAIM"),
      payment_percentage: row.payment_percentage ?? (isTax ? 100 : 75),
      payment_terms_label: row.payment_terms_label ?? (isTax ? "100% On Delivery" : "75% Advance with Order"),
      terms_delivery: row.terms_delivery ?? "25 Working Days from advance",
      terms_validity: row.terms_validity ?? "30 Days",
      items,
      quotation_scope_total: Number(row.quotation_scope_total || row.quotation_base_amount || row.invoice_amount || 0),
      taxable_amount: Number(row.invoice_amount || 0),
      tax_percent: 18,
      cgst_amount: Number(row.cgst_amount || Math.round(Number(row.tax_amount || 0) / 2)),
      sgst_amount: Number(row.sgst_amount || Math.round(Number(row.tax_amount || 0) / 2)),
      igst_amount: Number(row.igst_amount || 0),
      is_interstate: row.is_interstate || false,
      total_amount: Number(row.total_amount || 0),
      amount_received: Number(row.amount_received || 0),
      sent_on: row.sent_on ?? "",
      paid_on: row.paid_on ?? "",
      status: row.status ?? "Draft",
      payment_status: row.payment_status ?? "Unpaid",
      notes: row.user_notes ?? row.notes ?? "",
      bank_name: row.bank_name || defaultBankDetails.bank_name,
      account_name: row.account_name || defaultBankDetails.account_name,
      account_no: row.account_no || defaultBankDetails.account_no,
      ifsc_code: row.ifsc_code || defaultBankDetails.ifsc_code,
      branch: row.branch || defaultBankDetails.branch,
    });
    setOpen(true);
  }

  function openPreview(row: any) {
    setPreviewRow(row);
    setPreviewOpen(true);
  }

  async function save() {
    if (!form.invoice_no.trim() || !form.customer_name.trim()) {
      toast.error("Invoice number and customer name are required");
      return;
    }

    const totalTax = form.is_interstate ? form.igst_amount : form.cgst_amount + form.sgst_amount;
    const finalTotal = form.taxable_amount + totalTax;
    const received = Number(form.amount_received || 0);
    const payment_status = derivePaymentStatus(finalTotal, received);

    const payload: any = {
      invoice_no: form.invoice_no,
      quote_id: form.quote_id || null,
      customer_name: form.customer_name,
      invoice_date: form.invoice_date || null,
      due_date: form.due_date || null,
      invoice_amount: form.taxable_amount,
      tax_amount: totalTax,
      total_amount: finalTotal,
      amount_received: received,
      sent_on: form.sent_on || null,
      paid_on: payment_status === "Paid" ? form.paid_on || new Date().toISOString().slice(0, 10) : null,
      status: form.status,
      payment_status,
      notes: JSON.stringify({
        user_notes: form.notes,
        invoice_type: form.invoice_type,
        work_order_id: form.work_order_id,
        work_order_no: form.work_order_no,
        quote_id: form.quote_id,
        quote_no: form.quote_no,
        client_po_no: form.client_po_no,
        client_po_date: form.client_po_date,
        customer_gstin: form.customer_gstin,
        billing_address: form.billing_address,
        shipping_address: form.shipping_address,
        place_of_supply: form.place_of_supply,
        contact_person: form.contact_person,
        phone: form.phone,
        email: form.email,
        location: form.location,
        project_title: form.project_title,
        eway_bill_no: form.eway_bill_no,
        dispatch_from_name: form.dispatch_from_name,
        dispatch_from_address: form.dispatch_from_address,
        dispatch_from_gstin: form.dispatch_from_gstin,
        dispatch_from_pan: form.dispatch_from_pan,
        supplier_name: form.supplier_name,
        supplier_address: form.supplier_address,
        supplier_gstin: form.supplier_gstin,
        supplier_pan: form.supplier_pan,
        billing_mode: form.billing_mode,
        payment_percentage: form.payment_percentage,
        payment_terms_label: form.payment_terms_label,
        terms_delivery: form.terms_delivery,
        terms_validity: form.terms_validity,
        items: form.items,
        quotation_scope_total: form.quotation_scope_total,
        is_interstate: form.is_interstate,
        cgst_amount: form.cgst_amount,
        sgst_amount: form.sgst_amount,
        igst_amount: form.igst_amount,
        bank_name: form.bank_name,
        account_name: form.account_name,
        account_no: form.account_no,
        ifsc_code: form.ifsc_code,
        branch: form.branch,
      }),
    };

    const res = form.id
      ? await (supabase as any).from("sales_invoices").update(payload).eq("id", form.id)
      : await (supabase as any).from("sales_invoices").insert([payload]);

    if (res.error) return toast.error(res.error.message);
    toast.success(form.id ? `${form.invoice_type} updated` : `${form.invoice_type} created successfully`);
    setOpen(false);
    qc.invalidateQueries({ queryKey: ["sales_invoices"] });
  }

  async function markSent(row: any) {
    const today = new Date().toISOString().slice(0, 10);
    const { error } = await (supabase as any)
      .from("sales_invoices")
      .update({ sent_on: today, status: "Sent" })
      .eq("id", row.id);
    if (error) return toast.error(error.message);
    toast.success(`${row.invoice_type || "Invoice"} ${row.invoice_no} marked as sent`);
    qc.invalidateQueries({ queryKey: ["sales_invoices"] });
  }

  async function markPaid(row: any) {
    const today = new Date().toISOString().slice(0, 10);
    const { error } = await (supabase as any)
      .from("sales_invoices")
      .update({
        amount_received: Number(row.total_amount || 0),
        payment_status: "Paid",
        paid_on: today,
      })
      .eq("id", row.id);
    if (error) return toast.error(error.message);
    toast.success(`Payment recorded for ${row.invoice_no}`);
    qc.invalidateQueries({ queryKey: ["sales_invoices"] });
  }

  async function remove(row: any) {
    if (!confirm(`Delete ${row.invoice_type || "invoice"} ${row.invoice_no}?`)) return;
    const { error } = await (supabase as any).from("sales_invoices").delete().eq("id", row.id);
    if (error) return toast.error(error.message);
    toast.success("Invoice deleted");
    qc.invalidateQueries({ queryKey: ["sales_invoices"] });
  }

  const selectedWorkOrderObj = useMemo(() => {
    if (!form.work_order_id && !form.work_order_no) return null;
    return workOrders.find((w: any) => w.id === form.work_order_id || w.wo_number === form.work_order_no) || null;
  }, [workOrders, form.work_order_id, form.work_order_no]);

  const balanceUnbilled = Math.max(0, form.quotation_scope_total - form.taxable_amount);

  return (
    <div>
      <PageHeader title="Sales — Invoices & Proforma" />
      <div className="p-6 space-y-5">
        {/* KPI Cards */}
        <div className="grid md:grid-cols-4 gap-3">
          <StatCard label="Total Invoices / Proforma" value={totals.count} accent="accent" />
          <StatCard label="Proforma Invoices" value={totals.proformaCount} accent="primary" />
          <StatCard label="Sent to Clients" value={totals.sent} />
          <StatCard label="Paid & Collected" value={totals.paid} accent="green" />
        </div>
        <div className="grid md:grid-cols-4 gap-3">
          <StatCard label="Total Invoiced Value" value={fmtExactINR(totals.invoiced)} />
          <StatCard label="Amount Received" value={fmtExactINR(totals.received)} accent="green" />
          <StatCard label="Outstanding Balance" value={fmtExactINR(totals.outstanding)} accent="destructive" />
          <StatCard label="Unpaid Invoices" value={totals.unpaid} />
        </div>

        {/* Filter Bar & Creation Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search invoice no, customer, quote ref, PO ref..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="All Document Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Document Types</SelectItem>
              <SelectItem value="Proforma Invoice">Proforma Invoices</SelectItem>
              <SelectItem value="Tax Invoice">Tax Invoices</SelectItem>
            </SelectContent>
          </Select>

          <Select value={payFilter} onValueChange={setPayFilter}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Payment Status</SelectItem>
              {PAY_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            onClick={() => openNew("Proforma Invoice")}
            className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white shadow-sm font-semibold"
          >
            <Receipt className="h-4 w-4" /> + Proforma Invoice
          </Button>

          <Button
            onClick={() => openNew("Tax Invoice")}
            className="gap-1.5 bg-primary text-primary-foreground shadow-sm font-semibold"
          >
            <Plus className="h-4 w-4" /> New Tax Invoice
          </Button>
        </div>

        {/* Invoices Table */}
        <div className="border border-border rounded-lg bg-card overflow-x-auto shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Invoice # & Type</TableHead>
                <TableHead>Date & Due</TableHead>
                <TableHead>Customer / Client</TableHead>
                <TableHead>Order & PO Ref</TableHead>
                <TableHead>Billing Scope</TableHead>
                <TableHead className="text-right">Taxable Value</TableHead>
                <TableHead className="text-right font-bold">Total (incl. GST)</TableHead>
                <TableHead className="text-right">Received</TableHead>
                <TableHead className="text-right">Balance Due</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={11} className="text-center py-8 text-muted-foreground">
                    Loading invoices...
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={11} className="text-center py-10 text-muted-foreground">
                    No invoices found. Click <strong>"+ Proforma Invoice"</strong> to generate a commercial proforma against a Work Order / Purchase Order.
                  </TableCell>
                </TableRow>
              )}
              {rows.map((r) => {
                const balance = Number(r.total_amount || 0) - Number(r.amount_received || 0);
                const isProforma = r.invoice_type === "Proforma Invoice";

                return (
                  <TableRow key={r.id} className="hover:bg-muted/30 transition-colors">
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => openPreview(r)}
                        className="font-bold font-mono text-primary hover:text-sky-600 dark:hover:text-sky-400 hover:underline cursor-pointer text-left transition-colors flex flex-col items-start group"
                        title="Click to preview Invoice"
                      >
                        <span className="mono font-bold group-hover:underline">{r.invoice_no}</span>
                        <Badge
                          variant="outline"
                          className={`text-[10px] mt-0.5 font-semibold cursor-pointer ${isProforma
                            ? "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300"
                            : "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300"
                            }`}
                        >
                          {isProforma ? "Proforma" : "Tax Invoice"}
                        </Badge>
                      </button>
                    </TableCell>

                    <TableCell className="mono text-xs">
                      <div>{r.invoice_date}</div>
                      {r.due_date && <div className="text-muted-foreground text-[11px]">Due: {r.due_date}</div>}
                    </TableCell>

                    <TableCell>
                      <div className="font-semibold text-foreground">{r.customer_name}</div>
                      {r.contact_person && <div className="text-xs text-muted-foreground">Attn: {r.contact_person}</div>}
                    </TableCell>

                    <TableCell>
                      {r.work_order_no || r.quote_no ? (
                        <div>
                          <div className="mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                            {r.work_order_no ? `WO #${r.work_order_no}` : `#${r.quote_no}`}
                          </div>
                          {r.client_po_no && (
                            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono">PO: {r.client_po_no}</div>
                          )}
                          {r.project_title && (
                            <div className="text-[11px] text-muted-foreground line-clamp-1">{r.project_title}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">Direct Commercial Invoice</span>
                      )}
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant="secondary"
                        className={`text-xs font-semibold ${r.billing_mode === "FULL_ORDER"
                          ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          }`}
                      >
                        {r.billing_mode === "FULL_ORDER"
                          ? "100% Full Order"
                          : `${r.payment_percentage || 75}% Advance Claim`}
                      </Badge>
                    </TableCell>

                    <TableCell className="text-right tabular font-medium">
                      {fmtExactINR(Number(r.invoice_amount || 0))}
                    </TableCell>

                    <TableCell className="text-right tabular font-bold text-primary">
                      {fmtExactINR(Number(r.total_amount || 0))}
                    </TableCell>

                    <TableCell className="text-right tabular text-emerald-600 dark:text-emerald-400 font-medium">
                      {fmtExactINR(Number(r.amount_received || 0))}
                    </TableCell>

                    <TableCell className="text-right tabular font-semibold text-destructive">
                      {fmtExactINR(balance)}
                    </TableCell>

                    <TableCell>
                      <StatusBadge status={r.payment_status} />
                    </TableCell>

                    <TableCell className="text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Print Proforma Invoice"
                          onClick={() => handlePrintInvoice(r)}
                        >
                          <Printer className="h-4 w-4" />
                        </Button>

                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950"
                          title="Edit"
                          onClick={() => openEdit(r)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>

                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive hover:bg-destructive/10"
                          title="Delete"
                          onClick={() => remove(r)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* =========================================================================
          REAL PROFORMA INVOICE CREATION & EDIT MODAL
          ========================================================================= */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Receipt className="h-5 w-5 text-amber-600" />
                {form.id ? `Edit ${form.invoice_type}` : `Create ${form.invoice_type}`}
              </span>
              <Badge
                variant="outline"
                className={
                  form.invoice_type === "Proforma Invoice"
                    ? "bg-amber-50 text-amber-700 border-amber-300 font-bold"
                    : "bg-blue-50 text-blue-700 border-blue-300 font-bold"
                }
              >
                {form.invoice_type}
              </Badge>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-5 pt-1 text-xs">
            {/* Section 1: Document Identification & Work Order Link */}
            <div className="p-3.5 rounded-lg bg-muted/30 border border-border space-y-3">
              <div className="font-bold text-foreground text-xs uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-primary" /> Document & Work Order Association
              </div>
              <div className={`grid ${form.invoice_type === "Tax Invoice" ? "sm:grid-cols-4" : "sm:grid-cols-3"} gap-3`}>
                <div>
                  <Label className="text-xs font-semibold">Document Type</Label>
                  <Select
                    value={form.invoice_type}
                    onValueChange={(v: "Proforma Invoice" | "Tax Invoice") => {
                      const prefix = v === "Proforma Invoice" ? "PI" : "INV";
                      const yr = new Date().getFullYear();
                      const newNo = form.id ? form.invoice_no : `${prefix}/${yr}-${String(yr + 1).slice(-2)}/${String(data.length + 1).padStart(4, "0")}`;
                      const isTax = v === "Tax Invoice";
                      const nextBillingMode = isTax ? "FULL_ORDER" : form.billing_mode;
                      const nextPct = isTax ? 100 : (form.payment_percentage || 75);
                      const calc = computeTotals(form.items, nextBillingMode, nextPct, form.tax_percent, form.is_interstate);
                      setForm({
                        ...form,
                        invoice_type: v,
                        invoice_no: newNo,
                        billing_mode: nextBillingMode,
                        payment_percentage: nextPct,
                        quotation_scope_total: calc.scopeTotal,
                        taxable_amount: calc.taxable,
                        cgst_amount: calc.cgst,
                        sgst_amount: calc.sgst,
                        igst_amount: calc.igst,
                        total_amount: calc.total,
                        payment_terms_label: isTax ? "100% On Delivery / Dispatch" : "75% Advance with Order, balance before dispatch",
                      });
                    }}
                  >
                    <SelectTrigger className="mt-1 font-semibold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Proforma Invoice">Proforma Invoice (Pre-dispatch Commercial / Advance Claim)</SelectItem>
                      <SelectItem value="Tax Invoice">Tax Invoice (Final Dispatch Billing)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Invoice / PI Ref #</Label>
                  <Input
                    readOnly
                    value={form.invoice_no}
                    className="mt-1 font-mono font-bold bg-muted/40 text-primary cursor-not-allowed border-border/80 select-none"
                  />
                </div>

                {form.invoice_type === "Tax Invoice" && (
                  <div>
                    <Label className="text-xs font-semibold">E-Way Bill No</Label>
                    <Input
                      value={form.eway_bill_no}
                      onChange={(e) => setForm({ ...form, eway_bill_no: e.target.value })}
                      placeholder="e.g. 241829104812"
                      className="mt-1 font-mono"
                    />
                  </div>
                )}

                <div>
                  <Label className="text-xs font-semibold">Link Against Sales Order #</Label>
                  <Select
                    value={form.work_order_id || (form.work_order_no ? `wo_${form.work_order_no}` : "none")}
                    onValueChange={handleSelectWorkOrder}
                  >
                    <SelectTrigger className="mt-1 font-semibold text-indigo-600 dark:text-indigo-400">
                      <SelectValue placeholder="— Choose Sales Order —" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">— Direct Invoice (No Order Link) —</SelectItem>
                      {workOrders.map((wo: any) => {
                        const valStr = wo.totalValue ? ` (Scope: ${fmtExactINR(wo.totalValue)})` : "";
                        return (
                          <SelectItem key={wo.id} value={wo.id}>
                            Sales Order #{wo.wo_number} — {wo.partyName || "Customer"} {wo.projectName ? `(${wo.projectName})` : ""}{valStr}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Work Order Tracking Info Box (When linked to a work order) */}
              {selectedWorkOrderObj && (
                <div className="p-3 rounded bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <span className="text-muted-foreground block text-[10.5px]">Order Ref & Type:</span>
                      <strong className="text-foreground text-xs">{selectedWorkOrderObj.wo_type || "Work Order"} #{selectedWorkOrderObj.wo_number}</strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[10.5px]">Customer:</span>
                      <strong className="text-foreground text-xs truncate block">{selectedWorkOrderObj.partyName || "Customer"}</strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[10.5px]">Project Master:</span>
                      <strong className="text-foreground text-xs truncate block">{selectedWorkOrderObj.projectName || "General Site"}</strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[10.5px]">Total Order Scope:</span>
                      <strong className="text-indigo-700 dark:text-indigo-300 text-xs font-bold font-mono">
                        {fmtExactINR(selectedWorkOrderObj.totalValue || selectedWorkOrderObj.total_estimated_value || selectedWorkOrderObj.total_amount || 0)}
                      </strong>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Section 2: Real Billing Scope & Terms */}
            <div className="p-4 rounded-lg bg-card border border-border space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <Percent className="h-4 w-4 text-amber-600" />
                  {form.invoice_type === "Tax Invoice" ? "Tax Invoice Billing & GST Structure" : "Proforma Invoicing Terms & Milestone Scope"}
                </span>
                <Badge
                  variant="outline"
                  className={
                    form.invoice_type === "Tax Invoice"
                      ? "text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border-blue-300 font-mono font-bold"
                      : "text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-300 font-mono font-bold"
                  }
                >
                  {form.invoice_type === "Tax Invoice"
                    ? "Tax Invoice (100% Taxable Supply)"
                    : form.billing_mode === "FULL_ORDER"
                      ? "Full Order (100%)"
                      : `${form.payment_percentage}% Advance Payment Claim`}
                </Badge>
              </div>

              {form.invoice_type === "Proforma Invoice" ? (
                <div className="grid sm:grid-cols-3 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className={`h-auto py-2 px-3 flex flex-col items-start text-left text-xs transition-all ${form.billing_mode === "ADVANCE_CLAIM" && form.payment_percentage === 75
                      ? "border-amber-600 bg-amber-50/80 dark:bg-amber-950/70 text-amber-950 dark:text-amber-200 font-bold shadow-sm"
                      : "border-border hover:bg-muted/40"
                      }`}
                    onClick={() => handleBillingModeChange("ADVANCE_CLAIM", 75)}
                  >
                    <div className="flex items-center justify-between w-full mb-0.5">
                      <span className="font-bold">75% Advance with Order</span>
                      {form.billing_mode === "ADVANCE_CLAIM" && form.payment_percentage === 75 && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-amber-600" />
                      )}
                    </div>
                    <span className="text-[10.5px] text-muted-foreground font-normal">
                      Standard Quotation Payment Term (Balance 25% on Dispatch)
                    </span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className={`h-auto py-2 px-3 flex flex-col items-start text-left text-xs transition-all ${form.billing_mode === "FULL_ORDER"
                      ? "border-blue-600 bg-blue-50/80 dark:bg-blue-950/70 text-blue-950 dark:text-blue-200 font-bold shadow-sm"
                      : "border-border hover:bg-muted/40"
                      }`}
                    onClick={() => handleBillingModeChange("FULL_ORDER", 100)}
                  >
                    <div className="flex items-center justify-between w-full mb-0.5">
                      <span className="font-bold">100% Full Order Value</span>
                      {form.billing_mode === "FULL_ORDER" && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" />
                      )}
                    </div>
                    <span className="text-[10.5px] text-muted-foreground font-normal">
                      Total scope proforma for PO confirmation / LC
                    </span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className={`h-auto py-2 px-3 flex flex-col items-start text-left text-xs transition-all ${form.billing_mode === "BALANCE_DISPATCH"
                      ? "border-emerald-600 bg-emerald-50/80 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-200 font-bold shadow-sm"
                      : "border-border hover:bg-muted/40"
                      }`}
                    onClick={() => handleBillingModeChange("BALANCE_DISPATCH", 75)}
                  >
                    <div className="flex items-center justify-between w-full mb-0.5">
                      <span className="font-bold">25% Balance on Dispatch</span>
                      {form.billing_mode === "BALANCE_DISPATCH" && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      )}
                    </div>
                    <span className="text-[10.5px] text-muted-foreground font-normal">
                      Final balance claim before dispatch from factory
                    </span>
                  </Button>
                </div>
              ) : (
                <div className="flex items-center justify-between p-2.5 rounded bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs">
                  <span className="text-muted-foreground">
                    Tax Invoices represent 100% completed goods dispatch. GST is computed on the full taxable supply amount.
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.is_interstate}
                        onChange={(e) => {
                          const isInter = e.target.checked;
                          const calc = computeTotals(form.items, form.billing_mode, form.payment_percentage, form.tax_percent, isInter);
                          setForm({
                            ...form,
                            is_interstate: isInter,
                            cgst_amount: calc.cgst,
                            sgst_amount: calc.sgst,
                            igst_amount: calc.igst,
                            total_amount: calc.total,
                          });
                        }}
                        className="rounded border-slate-400"
                      />
                      Inter-state Supply (IGST 18%)
                    </label>
                  </div>
                </div>
              )}

              {/* Financial Calculation Breakdown Card */}
              <div className="bg-muted/30 p-3 rounded border border-border grid sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground text-[10.5px] block">Total Order Scope (Taxable):</span>
                  <strong className="text-foreground font-mono text-sm">{fmtExactINR(form.quotation_scope_total)}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground text-[10.5px] block">
                    Taxable Amount:
                  </span>
                  <strong className="text-amber-700 dark:text-amber-400 font-mono text-sm">{fmtExactINR(form.taxable_amount)}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground text-[10.5px] block">
                    {form.is_interstate ? "IGST @ 18%:" : "GST @ 18% (CGST 9% + SGST 9%):"}
                  </span>
                  <strong className="text-foreground font-mono text-sm">{fmtExactINR(form.cgst_amount + form.sgst_amount + form.igst_amount)}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground text-[10.5px] block">Grand Total (incl. GST):</span>
                  <strong className="text-primary font-mono text-base font-bold">{fmtExactINR(form.total_amount)}</strong>
                </div>
              </div>
            </div>

            {/* Section 3: Itemized Line Items Table (BOQ) */}
            <div className="p-4 rounded-lg bg-card border border-border space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <FileSpreadsheet className="h-4 w-4 text-primary" /> Itemized Scope & Particulars of Goods
                </span>
                <Button size="sm" variant="outline" onClick={handleAddLineItem} className="h-7 text-xs gap-1">
                  <Plus className="h-3.5 w-3.5" /> Add Line Item
                </Button>
              </div>

              <div className="border border-border rounded overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50 text-[11px]">
                      <TableHead className="w-8 text-center">#</TableHead>
                      <TableHead className="min-w-[240px]">Description of Goods / Scope</TableHead>
                      <TableHead className="w-24">HSN/SAC</TableHead>
                      <TableHead className="w-20 text-right">Qty</TableHead>
                      <TableHead className="w-20">Unit</TableHead>
                      <TableHead className="w-28 text-right">Unit Rate (₹)</TableHead>
                      <TableHead className="w-32 text-right">Amount (₹)</TableHead>
                      <TableHead className="w-10 text-center"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {form.items.map((item, idx) => (
                      <TableRow key={item.id || idx}>
                        <TableCell className="text-center mono text-muted-foreground font-semibold">{idx + 1}</TableCell>
                        <TableCell>
                          <Input
                            value={item.description}
                            onChange={(e) => handleLineItemChange(idx, "description", e.target.value)}
                            placeholder="Product / Service Description"
                            className="h-8 text-xs font-semibold"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            value={item.hsn_code}
                            onChange={(e) => handleLineItemChange(idx, "hsn_code", e.target.value)}
                            placeholder="68109100"
                            className="h-8 text-xs mono"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="1"
                            value={item.qty}
                            onChange={(e) => handleLineItemChange(idx, "qty", e.target.value)}
                            className="h-8 text-xs text-right font-mono"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            value={item.unit}
                            onChange={(e) => handleLineItemChange(idx, "unit", e.target.value)}
                            placeholder="Sets / Nos / ls"
                            className="h-8 text-xs"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            value={item.rate}
                            onChange={(e) => handleLineItemChange(idx, "rate", e.target.value)}
                            className="h-8 text-xs text-right font-mono font-semibold"
                          />
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-foreground pr-3">
                          {fmtExactINR(item.amount)}
                        </TableCell>
                        <TableCell className="text-center">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleRemoveLineItem(idx)}
                            className="h-7 w-7 text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>

            {/* Section 4: Buyer & Address Details */}
            {form.invoice_type === "Tax Invoice" ? (
              <div className="p-4 rounded-lg bg-card border border-border space-y-4 shadow-sm">
                <div className="font-bold text-foreground text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-primary" /> Tax Invoice 4-Box Address Architecture
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  {/* Box 1: Supplier */}
                  <div className="p-3 rounded border border-border/80 bg-muted/20 space-y-2">
                    <div className="font-bold text-primary flex items-center justify-between text-xs">
                      <span>1. Supplier (Registered Office)</span>
                      <span className="text-[10px] text-muted-foreground font-normal">Auto-filled default</span>
                    </div>
                    <div>
                      <Label className="text-[11px]">Supplier Company</Label>
                      <Input
                        value={form.supplier_name}
                        onChange={(e) => setForm({ ...form, supplier_name: e.target.value })}
                        className="h-8 text-xs mt-0.5"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px]">Supplier Address</Label>
                      <Textarea
                        rows={2}
                        value={form.supplier_address}
                        onChange={(e) => setForm({ ...form, supplier_address: e.target.value })}
                        className="text-xs mt-0.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[11px]">Supplier GSTIN</Label>
                        <Input
                          value={form.supplier_gstin}
                          onChange={(e) => setForm({ ...form, supplier_gstin: e.target.value })}
                          className="h-8 text-xs font-mono uppercase mt-0.5"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px]">Supplier PAN</Label>
                        <Input
                          value={form.supplier_pan}
                          onChange={(e) => setForm({ ...form, supplier_pan: e.target.value })}
                          className="h-8 text-xs font-mono uppercase mt-0.5"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Box 2: Recipient */}
                  <div className="p-3 rounded border border-border/80 bg-muted/20 space-y-2">
                    <div className="font-bold text-primary flex items-center justify-between text-xs">
                      <span>2. Recipient (Customer / Buyer)</span>
                    </div>
                    <div>
                      <Label className="text-[11px]">Recipient Name</Label>
                      <Input
                        value={form.customer_name}
                        onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                        className="h-8 text-xs mt-0.5 font-semibold"
                        placeholder="e.g. D Thangaraj"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px]">Recipient Address</Label>
                      <Textarea
                        rows={2}
                        value={form.billing_address}
                        onChange={(e) => setForm({ ...form, billing_address: e.target.value })}
                        placeholder="e.g. D R garden, Thindal, Erode, Tamil Nadu - 638012"
                        className="text-xs mt-0.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[11px]">Recipient GSTIN</Label>
                        <Input
                          value={form.customer_gstin}
                          onChange={(e) => setForm({ ...form, customer_gstin: e.target.value.toUpperCase() })}
                          className="h-8 text-xs font-mono uppercase mt-0.5"
                          placeholder="Optional if unregistered"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px]">Recipient PAN</Label>
                        <Input
                          value={form.contact_person}
                          onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                          className="h-8 text-xs mt-0.5"
                          placeholder="PAN / Builders ref"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Box 3: Dispatch From */}
                  <div className="p-3 rounded border border-border/80 bg-muted/20 space-y-2">
                    <div className="font-bold text-primary flex items-center justify-between text-xs">
                      <span>3. Dispatch From (Plant / Factory)</span>
                      <span className="text-[10px] text-muted-foreground font-normal">VME Factory</span>
                    </div>
                    <div>
                      <Label className="text-[11px]">Plant Name</Label>
                      <Input
                        value={form.dispatch_from_name}
                        onChange={(e) => setForm({ ...form, dispatch_from_name: e.target.value })}
                        className="h-8 text-xs mt-0.5"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px]">Plant Address</Label>
                      <Textarea
                        rows={2}
                        value={form.dispatch_from_address}
                        onChange={(e) => setForm({ ...form, dispatch_from_address: e.target.value })}
                        className="text-xs mt-0.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[11px]">Plant GSTIN</Label>
                        <Input
                          value={form.dispatch_from_gstin}
                          onChange={(e) => setForm({ ...form, dispatch_from_gstin: e.target.value })}
                          className="h-8 text-xs font-mono uppercase mt-0.5"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px]">Plant PAN</Label>
                        <Input
                          value={form.dispatch_from_pan}
                          onChange={(e) => setForm({ ...form, dispatch_from_pan: e.target.value })}
                          className="h-8 text-xs font-mono uppercase mt-0.5"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Box 4: Ship To */}
                  <div className="p-3 rounded border border-border/80 bg-muted/20 space-y-2">
                    <div className="font-bold text-primary flex items-center justify-between text-xs">
                      <span>4. Ship To (Consignee / Delivery Site)</span>
                    </div>
                    <div>
                      <Label className="text-[11px]">Consignee / Site Name</Label>
                      <Input
                        value={form.project_title || form.customer_name}
                        onChange={(e) => setForm({ ...form, project_title: e.target.value })}
                        className="h-8 text-xs mt-0.5"
                        placeholder="e.g. D Thangaraj"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px]">Ship To Address</Label>
                      <Textarea
                        rows={2}
                        value={form.shipping_address || form.billing_address}
                        onChange={(e) => setForm({ ...form, shipping_address: e.target.value })}
                        placeholder="Site delivery location"
                        className="text-xs mt-0.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[11px]">Site GSTIN</Label>
                        <Input
                          value={form.location}
                          onChange={(e) => setForm({ ...form, location: e.target.value })}
                          className="h-8 text-xs font-mono uppercase mt-0.5"
                          placeholder="GSTIN if any"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px]">Client PO Ref</Label>
                        <Input
                          value={form.client_po_no}
                          onChange={(e) => setForm({ ...form, client_po_no: e.target.value })}
                          className="h-8 text-xs font-mono mt-0.5"
                          placeholder="e.g. PO Ref #"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-card border border-border space-y-3 shadow-sm">
                <div className="font-bold text-foreground text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-primary" /> Customer / Buyer & Delivery Site Details
                </div>

                <div className="grid md:grid-cols-3 gap-3">
                  <div>
                    <Label className="text-xs font-semibold">Customer / Company Name</Label>
                    <Input
                      value={form.customer_name}
                      onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                      className="mt-1 font-semibold"
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Buyer GSTIN</Label>
                    <Input
                      value={form.customer_gstin}
                      onChange={(e) => setForm({ ...form, customer_gstin: e.target.value.toUpperCase() })}
                      placeholder="33AAAAA0000A1Z5"
                      className="mt-1 font-mono uppercase"
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Contact Person</Label>
                    <Input
                      value={form.contact_person}
                      onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                      className="mt-1"
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Contact Phone</Label>
                    <Input
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="mt-1"
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Email Address</Label>
                    <Input
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="mt-1"
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Customer PO / WO Ref #</Label>
                    <Input
                      value={form.client_po_no}
                      onChange={(e) => setForm({ ...form, client_po_no: e.target.value })}
                      placeholder="PO-2026-DEV-001"
                      className="mt-1 font-mono"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <Label className="text-xs font-semibold">Billing Address (Buyer)</Label>
                    <Textarea
                      rows={2}
                      value={form.billing_address}
                      onChange={(e) => setForm({ ...form, billing_address: e.target.value })}
                      placeholder="Complete corporate / billing address with pincode"
                      className="mt-1 text-xs"
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Delivery Site Location (Consignee)</Label>
                    <Textarea
                      rows={2}
                      value={form.shipping_address}
                      onChange={(e) => setForm({ ...form, shipping_address: e.target.value })}
                      placeholder="Site name / Delivery address"
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Section 5: Dates, Payment Terms & Bank Details */}
            <div className="grid md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-card border border-border space-y-3 shadow-sm">
                <div className="font-bold text-foreground text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-primary" /> Dates & Commercial Terms
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold">PI Issue Date</Label>
                    <Input
                      type="date"
                      value={form.invoice_date}
                      onChange={(e) => setForm({ ...form, invoice_date: e.target.value })}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Payment Due Date</Label>
                    <Input
                      type="date"
                      value={form.due_date}
                      onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                      className="mt-1"
                    />
                  </div>
                  <div className="col-span-2">
                    <Label className="text-xs font-semibold">Payment Terms Clause</Label>
                    <Input
                      value={form.payment_terms_label}
                      onChange={(e) => setForm({ ...form, payment_terms_label: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div className="col-span-2">
                    <Label className="text-xs font-semibold">Delivery Schedule Clause</Label>
                    <Input
                      value={form.terms_delivery}
                      onChange={(e) => setForm({ ...form, terms_delivery: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>
              </div>

              {form.invoice_type === "Proforma Invoice" && (
                <div className="p-4 rounded-lg bg-card border border-border space-y-3 shadow-sm">
                  <div className="font-bold text-foreground text-xs uppercase tracking-wider flex items-center gap-1.5">
                    <CreditCard className="h-4 w-4 text-primary" /> Bank Details for Direct RTGS / NEFT (Proforma Invoices)
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <Label className="text-[11px] font-semibold">Bank Name</Label>
                      <Input
                        value={form.bank_name}
                        onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                        className="mt-1 h-8 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] font-semibold">Account Number</Label>
                      <Input
                        value={form.account_no}
                        onChange={(e) => setForm({ ...form, account_no: e.target.value })}
                        className="mt-1 h-8 text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] font-semibold">IFSC Code</Label>
                      <Input
                        value={form.ifsc_code}
                        onChange={(e) => setForm({ ...form, ifsc_code: e.target.value.toUpperCase() })}
                        className="mt-1 h-8 text-xs font-mono font-bold uppercase"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] font-semibold">Branch</Label>
                      <Input
                        value={form.branch}
                        onChange={(e) => setForm({ ...form, branch: e.target.value })}
                        className="mt-1 h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0 mt-4">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} className="bg-primary text-primary-foreground font-semibold">
              {form.id ? `Update ${form.invoice_type}` : `Save & Generate ${form.invoice_type}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          REAL WORLD AUTHENTIC PRINTABLE INVOICE PREVIEW MODAL (TAX / PROFORMA)
          ========================================================================= */}
      {previewRow && (() => {
        const isTaxInvoice = previewRow.invoice_type === "Tax Invoice";
        const logoUrl = typeof window !== "undefined" ? window.location.origin + "/vme-logo.png" : "/vme-logo.png";
        const printOrderNo = previewRow.work_order_no || previewRow.quote_no || previewRow.client_po_no || (isTaxInvoice ? "Thangaraj Architect Tank" : "800732");
        const printOrderDate = formatDateDMY(previewRow.client_po_date || previewRow.invoice_date);
        const printInvoiceNo = previewRow.invoice_no || (isTaxInvoice ? "VMEPP/26-27/0775" : "VMEPP/26-27/PI050");
        const printInvoiceDate = formatDateDMY(previewRow.invoice_date);
        const printEwayBillNo = previewRow.eway_bill_no || "";

        const supplierName = previewRow.supplier_name || defaultSupplierDetails.supplier_name;
        const supplierAddress = previewRow.supplier_address || defaultSupplierDetails.supplier_address;
        const supplierGstin = previewRow.supplier_gstin || defaultSupplierDetails.supplier_gstin;
        const supplierPan = previewRow.supplier_pan || defaultSupplierDetails.supplier_pan;

        const plantName = previewRow.dispatch_from_name || defaultPlantDetails.plant_name;
        const plantAddress = previewRow.dispatch_from_address || defaultPlantDetails.plant_address;
        const plantGstin = previewRow.dispatch_from_gstin || defaultPlantDetails.plant_gstin;
        const plantPan = previewRow.dispatch_from_pan || defaultPlantDetails.plant_pan;

        const printBuyerName = previewRow.customer_name || (isTaxInvoice ? "D Thangaraj" : "Sri balaji casting pvt ltd");
        const printBuyerAddress = previewRow.billing_address || previewRow.location || (isTaxInvoice ? "D R garden\nThindal\nErode\nTamil Nadu\nIndia - 638012" : "No.106, Jaganathapuram-II Group,\nAthipedu Village Ponneri taluk,\nTiruvallur\nTamil Nadu\nIndia - 600067");

        const printSupplyName = previewRow.project_title || previewRow.customer_name || (isTaxInvoice ? "D Thangaraj" : "Sri balaji casting pvt ltd");
        const printSupplyAddress = previewRow.shipping_address || previewRow.location || previewRow.billing_address || (isTaxInvoice ? "D R garden\nThindal\nErode\nTamil Nadu\nIndia - 638012" : "No.106, Jaganathapuram-II Group,\nAthipedu Village Ponneri taluk,\nTiruvallur\nTamil Nadu\nIndia - 600067");

        const printBuyerContact = previewRow.contact_person || "";
        const printSupplyContact = previewRow.contact_person || "";

        const printBuyerPhone = previewRow.phone || "";
        const printSupplyPhone = previewRow.phone || "";

        const printBuyerEmail = previewRow.email || "";
        const printSupplyEmail = previewRow.email || "";

        const printBuyerGSTIN = previewRow.customer_gstin || "";
        const printSupplyGSTIN = previewRow.customer_gstin || "";

        const printBuyerPAN = previewRow.customer_gstin ? derivePanFromGst(previewRow.customer_gstin) : (previewRow.customer_name?.includes("Thangaraj") ? "Builders" : "");
        const printSupplyPAN = previewRow.customer_gstin ? derivePanFromGst(previewRow.customer_gstin) : "";

        const items: InvoiceLineItem[] = previewRow.items && previewRow.items.length > 0 ? previewRow.items : [
          {
            id: "item-default",
            description: previewRow.project_title || (isTaxInvoice ? "Precast Tank 21 KLD - 02 Nos" : "Septic Tank - Precast - 12500 Litres"),
            hsn_code: "68109100",
            qty: isTaxInvoice ? 2 : 1,
            unit: isTaxInvoice ? "ls" : "Nos",
            rate: isTaxInvoice ? 120750 : Number(previewRow.quotation_scope_total || previewRow.invoice_amount || 562500),
            amount: isTaxInvoice ? 241500 : Number(previewRow.quotation_scope_total || previewRow.invoice_amount || 562500),
          }
        ];

        const scopeTotal = items.reduce((s, it) => s + (Number(it.amount) || 0), 0);
        const isAdvanceClaim = !isTaxInvoice && previewRow.billing_mode !== "FULL_ORDER";
        const advancePct = previewRow.payment_percentage || 75;
        const taxableAmount = isAdvanceClaim ? Math.round(scopeTotal * (advancePct / 100)) : scopeTotal;

        const isInterstate = Boolean(previewRow.is_interstate);
        const sgstAmount = isInterstate ? 0 : Math.round(taxableAmount * 0.09);
        const cgstAmount = isInterstate ? 0 : Math.round(taxableAmount * 0.09);
        const igstAmount = isInterstate ? Math.round(taxableAmount * 0.18) : 0;
        const grandTotal = taxableAmount + sgstAmount + cgstAmount + igstAmount;

        return (
          <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
            <DialogContent className="max-w-4xl max-h-[94vh] overflow-y-auto p-4 bg-slate-900 border border-slate-700 text-slate-100">
              <DialogHeader className="no-print pb-2 border-b border-slate-800">
                <DialogTitle className="flex items-center justify-between text-base text-slate-100">
                  <span className="flex items-center gap-2">
                    <Receipt className={`h-4 w-4 ${isTaxInvoice ? "text-blue-400" : "text-amber-400"}`} /> {previewRow.invoice_type || "Invoice"} Preview — {printInvoiceNo}
                  </span>
                  <Button size="sm" onClick={() => handlePrintInvoice(previewRow)} className="bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 mr-6">
                    <Printer className="h-4 w-4" /> Print Document
                  </Button>
                </DialogTitle>
              </DialogHeader>

              {/* Clean White A4 Paper Sheet */}
              <div className="bg-slate-950 p-2 sm:p-4 rounded-lg flex justify-center overflow-x-auto">
                <div
                  id="invoice-print-sheet"
                  className="w-full max-w-[720px] bg-white text-black select-text shadow-2xl p-6"
                  style={{
                    fontFamily: 'Arial, "Helvetica Neue", Helvetica, sans-serif',
                    fontSize: "10.5px",
                    lineHeight: "1.3",
                    color: "#000000",
                    backgroundColor: "#ffffff",
                    minHeight: "960px"
                  }}
                >
                  {/* 1. Header: Logo, Company Info, Contact/PAN/GSTIN */}
                  <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "8px" }}>
                    <tbody>
                      <tr>
                        <td style={{ width: "25%", verticalAlign: "top", padding: 0 }}>
                          <img
                            src={logoUrl}
                            alt="VME Precast"
                            style={{ maxHeight: "52px", width: "auto" }}
                          />
                        </td>
                        <td style={{ width: "45%", verticalAlign: "top", padding: "0 8px", lineHeight: "1.35" }}>
                          <div style={{ fontWeight: "bold", fontSize: "12.5px" }}>VME Precast Products</div>
                          <div>No 114, Shop No 5</div>
                          <div>TS Krishna Nagar, Mugappair East,</div>
                          <div>Chennai - 600037</div>
                          <div>Tamil Nadu</div>
                        </td>
                        <td style={{ width: "30%", verticalAlign: "top", padding: 0, lineHeight: "1.4" }}>
                          <div>Contact Number :</div>
                          <div style={{ height: "14px" }}></div>
                          <div>Pan No : AATFV6546M</div>
                          <div>GSTIN : 33AATFV6546M1ZB</div>
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  {isTaxInvoice ? (
                    /* ==========================================
                       2. TAX INVOICE STRUCTURE (AUTHENTIC CLIENT LAYOUT)
                       ========================================== */
                    <div style={{ width: "100%", border: "1.5px solid #000", boxSizing: "border-box" }}>
                      {/* Title Banner */}
                      <div style={{ textAlign: "center", fontWeight: "bold", fontSize: "13.5px", letterSpacing: "0.5px", padding: "5px", borderBottom: "1px solid #000" }}>
                        Tax Invoice
                      </div>

                      {/* Top Metadata Grid (6 columns) */}
                      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                        <colgroup>
                          <col style={{ width: "12%" }} />
                          <col style={{ width: "38%" }} />
                          <col style={{ width: "12%" }} />
                          <col style={{ width: "12%" }} />
                          <col style={{ width: "14%" }} />
                          <col style={{ width: "12%" }} />
                        </colgroup>
                        <tbody>
                          <tr>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>OrderNo</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{printOrderNo}</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>OrderDate</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{printOrderDate}</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Eway Bill No</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderBottom: "1px solid #000" }}>{printEwayBillNo}</td>
                          </tr>
                          <tr>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Invoice No</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{printInvoiceNo}</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Invoice Date</td>
                            <td colSpan={3} style={{ fontWeight: "bold", padding: "3px 5px", borderBottom: "1px solid #000" }}>{printInvoiceDate}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* 4-Box Address Grid (Supplier & Recipient on top row, Dispatch From & Ship To on bottom row) */}
                      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                        <colgroup>
                          <col style={{ width: "50%" }} />
                          <col style={{ width: "50%" }} />
                        </colgroup>
                        <tbody>
                          {/* Row 1 Headers */}
                          <tr>
                            <td style={{ fontWeight: "bold", padding: "3px 6px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Supplier</td>
                            <td style={{ fontWeight: "bold", padding: "3px 6px", borderBottom: "1px solid #000" }}>Recipient</td>
                          </tr>
                          {/* Row 1 Addresses */}
                          <tr style={{ verticalAlign: "top" }}>
                            <td style={{ padding: "4px 6px", borderRight: "1px solid #000", borderBottom: "1px solid #000", lineHeight: "1.35", height: "105px" }}>
                              <div style={{ fontWeight: "bold" }}>{supplierName}</div>
                              <div style={{ whiteSpace: "pre-line" }}>{supplierAddress}</div>
                              <div style={{ margin: "3px 0 0 0" }}>GSTIN - {supplierGstin}</div>
                              <div>PAN No. - {supplierPan}</div>
                            </td>
                            <td style={{ padding: "4px 6px", borderBottom: "1px solid #000", lineHeight: "1.35", height: "105px" }}>
                              <div style={{ fontWeight: "bold" }}>{printBuyerName}</div>
                              <div style={{ whiteSpace: "pre-line" }}>{printBuyerAddress}</div>
                              <div style={{ margin: "3px 0 0 0" }}>GSTIN - {printBuyerGSTIN || "-"}</div>
                              <div>PAN No. - {printBuyerPAN || "-"}</div>
                            </td>
                          </tr>
                          {/* Row 2 Headers */}
                          <tr>
                            <td style={{ fontWeight: "bold", padding: "3px 6px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Dispatch From</td>
                            <td style={{ fontWeight: "bold", padding: "3px 6px", borderBottom: "1px solid #000" }}>Ship To</td>
                          </tr>
                          {/* Row 2 Addresses */}
                          <tr style={{ verticalAlign: "top" }}>
                            <td style={{ padding: "4px 6px", borderRight: "1px solid #000", borderBottom: "1px solid #000", lineHeight: "1.35", height: "105px" }}>
                              <div style={{ fontWeight: "bold" }}>{plantName}</div>
                              <div style={{ whiteSpace: "pre-line" }}>{plantAddress}</div>
                              <div style={{ margin: "3px 0 0 0" }}>GSTIN - {plantGstin}</div>
                              <div>PAN No. - {plantPan}</div>
                            </td>
                            <td style={{ padding: "4px 6px", borderBottom: "1px solid #000", lineHeight: "1.35", height: "105px" }}>
                              <div style={{ fontWeight: "bold" }}>{printSupplyName}</div>
                              <div style={{ whiteSpace: "pre-line" }}>{printSupplyAddress}</div>
                              <div style={{ margin: "3px 0 0 0" }}>GSTIN - {printSupplyGSTIN || printBuyerGSTIN || "-"}</div>
                              <div>PAN No. - {printSupplyPAN || printBuyerPAN || "-"}</div>
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      {/* 3. Items Table */}
                      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                        <colgroup>
                          <col style={{ width: "6%" }} />
                          <col style={{ width: "44%" }} />
                          <col style={{ width: "13%" }} />
                          <col style={{ width: "7%" }} />
                          <col style={{ width: "7%" }} />
                          <col style={{ width: "11%" }} />
                          <col style={{ width: "12%" }} />
                        </colgroup>
                        <tbody>
                          <tr style={{ backgroundColor: "#b8dcf2", fontWeight: "bold", textAlign: "center" }}>
                            <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", backgroundColor: "#b8dcf2" }}>S.No.</td>
                            <td style={{ padding: "4px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000", textAlign: "center", backgroundColor: "#b8dcf2" }}>Description</td>
                            <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", backgroundColor: "#b8dcf2" }}>HSN/SAC Code</td>
                            <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", backgroundColor: "#b8dcf2" }}>Unit</td>
                            <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", textAlign: "right", backgroundColor: "#b8dcf2" }}>Quantity</td>
                            <td style={{ padding: "4px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000", textAlign: "right", backgroundColor: "#b8dcf2" }}>Rate</td>
                            <td style={{ padding: "4px 4px", borderBottom: "1px solid #000", textAlign: "right", backgroundColor: "#b8dcf2" }}>Amount</td>
                          </tr>

                          {items.map((it, idx) => (
                            <tr key={it.id || idx}>
                              <td style={{ textAlign: "center", verticalAlign: "top", padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{idx + 1}</td>
                              <td style={{ verticalAlign: "top", padding: "4px 6px", borderRight: "1px solid #000", borderBottom: "1px solid #000", fontWeight: "bold" }}>{it.description}</td>
                              <td style={{ textAlign: "center", verticalAlign: "top", padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{it.hsn_code || "68109100"}</td>
                              <td style={{ textAlign: "center", verticalAlign: "top", padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{it.unit || "Nos"}</td>
                              <td style={{ textAlign: "right", verticalAlign: "top", padding: "4px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{it.qty}</td>
                              <td style={{ textAlign: "right", verticalAlign: "top", padding: "4px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>₹ {Number(it.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                              <td style={{ textAlign: "right", verticalAlign: "top", padding: "4px 4px", borderBottom: "1px solid #000" }}>₹ {Number(it.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            </tr>
                          ))}

                          {/* Sub Total & Taxes */}
                          <tr>
                            <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000", fontWeight: "bold" }}>Sub Total</td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000", fontWeight: "bold" }}>₹ {scopeTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                          <tr>
                            <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>SGST {isInterstate ? '0.00' : '9.00'}%</td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000" }}>₹ {sgstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                          <tr>
                            <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>CGST {isInterstate ? '0.00' : '9.00'}%</td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000" }}>₹ {cgstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                          <tr>
                            <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>IGST {isInterstate ? '18.00' : '0.00'}%</td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000" }}>₹ {igstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                          <tr style={{ fontWeight: "bold" }}>
                            <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                            <td style={{ textAlign: "right", padding: "4px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000", fontWeight: "bold" }}>Grand Total</td>
                            <td style={{ textAlign: "right", padding: "4px 4px", borderBottom: "1px solid #000", fontWeight: "bold" }}>₹ {grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* Amount in words & Signatory Layout */}
                      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                        <colgroup>
                          <col style={{ width: "58%" }} />
                          <col style={{ width: "42%" }} />
                        </colgroup>
                        <tbody>
                          <tr>
                            <td style={{ fontWeight: "bold", padding: "4px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Amount in Words</td>
                            <td style={{ fontWeight: "bold", padding: "4px 5px", borderBottom: "1px solid #000", textAlign: "right" }}>Grand Total: ₹ {grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                          <tr style={{ verticalAlign: "top" }}>
                            <td style={{ padding: "6px 8px", borderRight: "1px solid #000", fontSize: "10px" }}>
                              <div style={{ fontWeight: "bold", marginBottom: "12px", fontSize: "10.5px" }}>{numberToWordsIndian(grandTotal)}</div>
                              <div style={{ marginTop: "14px", fontSize: "9.5px", color: "#222", lineHeight: "1.35" }}>Declaration: We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</div>
                            </td>
                            <td style={{ padding: "6px 8px", textAlign: "center", position: "relative", fontSize: "10px" }}>
                              <div style={{ fontWeight: "bold", textAlign: "right" }}>For VME Precast Products</div>
                              <div style={{ height: "52px" }}></div>
                              <div style={{ fontWeight: "bold", borderTop: "1px dashed #666", display: "inline-block", paddingTop: "2px", width: "80%" }}>Authorised Signatory</div>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    /* ==========================================
                       2. PROFORMA INVOICE STRUCTURE
                       ========================================== */
                    <div style={{ width: "100%", border: "1.5px solid #000", boxSizing: "border-box" }}>
                      {/* Title Banner */}
                      <div style={{ textAlign: "center", fontWeight: "bold", fontSize: "13.5px", letterSpacing: "0.5px", padding: "5px", borderBottom: "1px solid #000", textTransform: "uppercase" }}>
                        PROFORMA INVOICE
                      </div>

                      {/* Top Metadata (4 cols: 14% / 36% / 14% / 36%) */}
                      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                        <colgroup>
                          <col style={{ width: "14%" }} />
                          <col style={{ width: "36%" }} />
                          <col style={{ width: "14%" }} />
                          <col style={{ width: "36%" }} />
                        </colgroup>
                        <tbody>
                          <tr>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>OrderNo</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{printOrderNo}</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>OrderDate</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderBottom: "1px solid #000" }}>{printOrderDate}</td>
                          </tr>
                          <tr>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Invoice No</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{printInvoiceNo}</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Invoice Date</td>
                            <td style={{ fontWeight: "bold", padding: "3px 5px", borderBottom: "1px solid #000" }}>{printInvoiceDate}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* Buyer & Place of Supply / Work (50%/50% split with 14%/36%/14%/36% equal column alignment) */}
                      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                        <colgroup>
                          <col style={{ width: "14%" }} />
                          <col style={{ width: "36%" }} />
                          <col style={{ width: "14%" }} />
                          <col style={{ width: "36%" }} />
                        </colgroup>
                        <tbody>
                          <tr>
                            <td colSpan={2} style={{ width: "50%", textAlign: "center", fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Buyer</td>
                            <td colSpan={2} style={{ width: "50%", textAlign: "center", fontWeight: "bold", padding: "3px 5px", borderBottom: "1px solid #000" }}>Place of Supply/Work</td>
                          </tr>
                          <tr style={{ verticalAlign: "top" }}>
                            <td colSpan={2} style={{ width: "50%", padding: "4px 6px", borderRight: "1px solid #000", borderBottom: "1px solid #000", lineHeight: "1.35", height: "85px" }}>
                              <div style={{ fontWeight: "bold" }}>{printBuyerName}</div>
                              <div style={{ whiteSpace: "pre-line" }}>{printBuyerAddress}</div>
                            </td>
                            <td colSpan={2} style={{ width: "50%", padding: "4px 6px", borderBottom: "1px solid #000", lineHeight: "1.35", height: "85px" }}>
                              <div style={{ fontWeight: "bold" }}>{printSupplyName}</div>
                              <div style={{ whiteSpace: "pre-line" }}>{printSupplyAddress}</div>
                            </td>
                          </tr>
                          <tr>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Contact Person</td>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{printBuyerContact}</td>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Contact Person</td>
                            <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{printSupplyContact}</td>
                          </tr>
                          <tr>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Contact No</td>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{printBuyerPhone}</td>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Contact No</td>
                            <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{printSupplyPhone}</td>
                          </tr>
                          <tr>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Email Id</td>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{printBuyerEmail}</td>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Email Id</td>
                            <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{printSupplyEmail}</td>
                          </tr>
                          <tr>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>GSTIN</td>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{printBuyerGSTIN}</td>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>GSTIN</td>
                            <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{printSupplyGSTIN}</td>
                          </tr>
                          <tr>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>PAN Number</td>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{printBuyerPAN}</td>
                            <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>PAN Number</td>
                            <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{printSupplyPAN}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* 3. Items Table */}
                      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                        <colgroup>
                          <col style={{ width: "6%" }} />
                          <col style={{ width: "44%" }} />
                          <col style={{ width: "13%" }} />
                          <col style={{ width: "7%" }} />
                          <col style={{ width: "7%" }} />
                          <col style={{ width: "11%" }} />
                          <col style={{ width: "12%" }} />
                        </colgroup>
                        <tbody>
                          <tr style={{ backgroundColor: "#b8dcf2", fontWeight: "bold", textAlign: "center" }}>
                            <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", backgroundColor: "#b8dcf2" }}>S.No.</td>
                            <td style={{ padding: "4px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000", textAlign: "center", backgroundColor: "#b8dcf2" }}>Description</td>
                            <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", backgroundColor: "#b8dcf2" }}>HSN/SAC Code</td>
                            <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", backgroundColor: "#b8dcf2" }}>Unit</td>
                            <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", textAlign: "right", backgroundColor: "#b8dcf2" }}>Quantity</td>
                            <td style={{ padding: "4px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000", textAlign: "right", backgroundColor: "#b8dcf2" }}>Rate</td>
                            <td style={{ padding: "4px 4px", borderBottom: "1px solid #000", textAlign: "right", backgroundColor: "#b8dcf2" }}>Amount</td>
                          </tr>

                          {items.map((it, idx) => (
                            <tr key={it.id || idx}>
                              <td style={{ textAlign: "center", verticalAlign: "top", padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{idx + 1}</td>
                              <td style={{ verticalAlign: "top", padding: "4px 6px", borderRight: "1px solid #000", borderBottom: "1px solid #000", fontWeight: "bold" }}>{it.description}</td>
                              <td style={{ textAlign: "center", verticalAlign: "top", padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{it.hsn_code || "68109100"}</td>
                              <td style={{ textAlign: "center", verticalAlign: "top", padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{it.unit || "Nos"}</td>
                              <td style={{ textAlign: "right", verticalAlign: "top", padding: "4px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{it.qty}</td>
                              <td style={{ textAlign: "right", verticalAlign: "top", padding: "4px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>₹ {Number(it.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                              <td style={{ textAlign: "right", verticalAlign: "top", padding: "4px 4px", borderBottom: "1px solid #000" }}>₹ {Number(it.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            </tr>
                          ))}

                          {/* Sub Total & Taxes */}
                          <tr>
                            <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000", fontWeight: "bold" }}>Sub Total</td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000", fontWeight: "bold" }}>₹ {scopeTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                          {isAdvanceClaim ? (
                            <tr>
                              <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                              <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000", fontWeight: "bold" }}>{advancePct}% Advance</td>
                              <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000", fontWeight: "bold" }}>₹ {taxableAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            </tr>
                          ) : null}
                          <tr>
                            <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>SGST {isInterstate ? '0.00' : '9.00'}%</td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000" }}>₹ {sgstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                          <tr>
                            <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>CGST {isInterstate ? '0.00' : '9.00'}%</td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000" }}>₹ {cgstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                          <tr>
                            <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>IGST {isInterstate ? '18.00' : '0.00'}%</td>
                            <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000" }}>₹ {igstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                          <tr style={{ fontWeight: "bold" }}>
                            <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                            <td style={{ textAlign: "right", padding: "4px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000", fontWeight: "bold" }}>Grand Total</td>
                            <td style={{ textAlign: "right", padding: "4px 4px", borderBottom: "1px solid #000", fontWeight: "bold" }}>₹ {grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* Amount in words */}
                      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                        <colgroup>
                          <col style={{ width: "18%" }} />
                          <col style={{ width: "82%" }} />
                        </colgroup>
                        <tbody>
                          <tr>
                            <td style={{ fontWeight: "bold", padding: "4px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Amount in Words</td>
                            <td style={{ fontWeight: "bold", padding: "4px 5px", borderBottom: "1px solid #000" }}>{numberToWordsIndian(grandTotal)}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* Bank Details, Terms & Signatures */}
                      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10px" }}>
                        <colgroup>
                          <col style={{ width: "58%" }} />
                          <col style={{ width: "42%" }} />
                        </colgroup>
                        <tbody>
                          <tr style={{ verticalAlign: "top" }}>
                            <td style={{ padding: "6px 8px", borderRight: "1px solid #000" }}>
                              <div style={{ fontWeight: "bold", textDecoration: "underline", marginBottom: "3px" }}>Bank Details for Wire Transfer (RTGS / NEFT / IMPS):</div>
                              <div><strong>Bank:</strong> {previewRow.bank_name || defaultBankDetails.bank_name} &nbsp;|&nbsp; <strong>Branch:</strong> {previewRow.branch || defaultBankDetails.branch}</div>
                              <div><strong>A/C Name:</strong> {previewRow.account_name || defaultBankDetails.account_name}</div>
                              <div><strong>A/C No:</strong> <span style={{ fontFamily: "monospace", fontWeight: "bold" }}>{previewRow.account_no || defaultBankDetails.account_no}</span> &nbsp;|&nbsp; <strong>IFSC:</strong> <span style={{ fontFamily: "monospace", fontWeight: "bold" }}>{previewRow.ifsc_code || defaultBankDetails.ifsc_code}</span></div>
                              <div style={{ marginTop: "6px", fontWeight: "bold", textDecoration: "underline" }}>Commercial Terms & Conditions:</div>
                              <div style={{ fontSize: "9.5px", color: "#333" }}>1. {previewRow.payment_terms_label || "75% Advance with Order, balance before dispatch."}</div>
                              <div style={{ fontSize: "9.5px", color: "#333" }}>2. {previewRow.terms_delivery || "Delivery within 25 Working Days from receipt of advance."}</div>
                              <div style={{ fontSize: "9.5px", color: "#333" }}>3. {previewRow.terms_validity || "Validity: 30 Days from date of Proforma Invoice."}</div>
                            </td>
                            <td style={{ padding: "6px 8px", textAlign: "center", position: "relative" }}>
                              <div style={{ fontWeight: "bold", textAlign: "right" }}>For VME Precast Products</div>
                              <div style={{ height: "48px" }}></div>
                              <div style={{ fontWeight: "bold", borderTop: "1px dashed #666", display: "inline-block", paddingTop: "2px", width: "80%" }}>Authorised Signatory</div>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Footnote */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "9.5px", marginTop: "6px", padding: "0 4px" }}>
                    <span style={{ margin: "0 auto", paddingLeft: "120px" }}>Page : 1 / 1</span>
                    <span>Printed on: {formatPrintedDateTime()}</span>
                  </div>
                </div>
              </div>

              <DialogFooter className="no-print pt-2 border-t border-slate-800 flex justify-between sm:justify-between items-center">
                <Button variant="outline" size="sm" onClick={() => setPreviewOpen(false)}>Close</Button>
                <Button size="sm" onClick={() => handlePrintInvoice(previewRow)} className="bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 font-semibold">
                  <Printer className="h-4 w-4" /> Print Document
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}
    </div>
  );
}
