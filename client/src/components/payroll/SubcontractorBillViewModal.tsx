import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { generateSubcontractorBillPdf, SubcontractorBillPdfInput, numberToWordsINR } from "@/lib/pdf";
import { Loader2, FileDown, Printer } from "lucide-react";
import { useState, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompanySettings } from "@/lib/company-settings";

interface SubcontractorBillViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  subcontractor: any;
  project: any;
  dateRange: string;
  logs: { steel: any[], concrete: any[], mould: any[] };
}

export function SubcontractorBillViewModal({
  isOpen,
  onClose,
  subcontractor,
  project,
  dateRange,
  logs
}: SubcontractorBillViewModalProps) {
  const [loading, setLoading] = useState(false);
  const { data: companySettings } = useCompanySettings(true);

  const [tdsPercentage, setTdsPercentage] = useState(1);
  const [retentionPercentage, setRetentionPercentage] = useState(0);

  const pdfInput = useMemo<SubcontractorBillPdfInput | null>(() => {
    if (!subcontractor || !isOpen) return null;

    let sno = 1;
    const tableRows = [];
    
    // Process Steel
    for (const log of logs.steel || []) {
      tableRows.push({
        sno: sno++,
        description: `${project?.code || ""}-${log.elementId}-${new Date(log.date).toLocaleDateString("en-IN")}-Binding & Placing (ton) - Steel`,
        uom: "ton",
        qty: log.qty / 1000,
        rate: log.rate * 1000,
        amount: log.amount
      });
    }

    // Process Concrete
    for (const log of logs.concrete || []) {
      tableRows.push({
        sno: sno++,
        description: `${project?.code || ""}-${log.elementId}-${new Date(log.date).toLocaleDateString("en-IN")}-Concrete Casting (m³)`,
        uom: "m³",
        qty: log.qty,
        rate: log.rate,
        amount: log.amount
      });
    }

    // Process Mould
    for (const log of logs.mould || []) {
      tableRows.push({
        sno: sno++,
        description: `${project?.code || ""}-${log.elementId}-${new Date(log.date).toLocaleDateString("en-IN")}-Mould Preparation (Nos)`,
        uom: "Nos",
        qty: log.qty,
        rate: log.rate,
        amount: log.amount
      });
    }

    const steelTotal = (logs.steel || []).reduce((acc: number, log: any) => acc + log.amount, 0);
    const concreteTotal = (logs.concrete || []).reduce((acc: number, log: any) => acc + log.amount, 0);
    const mouldTotal = (logs.mould || []).reduce((acc: number, log: any) => acc + log.amount, 0);
    
    const subTotal = tableRows.reduce((acc, r) => acc + r.amount, 0);
    const tdsAmount = subTotal * (tdsPercentage / 100);
    const retentionAmount = subTotal * (retentionPercentage / 100);
    
    // Grand Total before rounding
    const rawGrandTotal = subTotal - tdsAmount - retentionAmount;
    const grandTotal = Math.round(rawGrandTotal);
    const roundOff = grandTotal - rawGrandTotal;

    const billNo = `SB-${new Date().getTime().toString().slice(-6)}`;
    const billDate = new Date().toLocaleDateString("en-IN").replace(/\//g, "-");
    
    return {
      billNo,
      billDate,
      billingPeriod: dateRange || "N/A",
      subcontractor: {
        name: subcontractor.company_name || subcontractor.name || "-",
        address: subcontractor.billing_address || subcontractor.address || "-",
        pan: subcontractor.pan_number || subcontractor.pan || "-",
      },
      rows: tableRows,
      steelTotal,
      concreteTotal,
      mouldTotal,
      subTotal,
      tdsPercentage,
      retentionPercentage,
      tdsAmount: -tdsAmount,
      retentionAmount: -retentionAmount,
      roundOff,
      grandTotal,
    };
  }, [subcontractor, project, dateRange, logs, tdsPercentage, retentionPercentage, isOpen]);

  const handleDownload = async () => {
    if (!pdfInput) return;
    setLoading(true);
    await generateSubcontractorBillPdf({ ...pdfInput });
    setLoading(false);
  };

  const handlePrint = async () => {
    if (!pdfInput) return;
    setLoading(true);
    await generateSubcontractorBillPdf({ ...pdfInput, print: true });
    setLoading(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-[1200px] p-0 overflow-hidden h-[95vh] flex flex-col bg-zinc-50 border-zinc-200 shadow-2xl rounded-xl">
        <DialogHeader className="px-6 py-4 border-b border-zinc-200 bg-white flex-row items-center justify-between sticky top-0 z-10 shrink-0">
          <div>
            <DialogTitle className="text-xl font-bold text-zinc-900 tracking-tight">
              Labour Bill Preview
            </DialogTitle>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handlePrint} disabled={loading} className="h-9 gap-2 shadow-sm font-medium border-zinc-200 hover:bg-zinc-100 hover:text-zinc-900">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} Print
            </Button>
            <Button size="sm" onClick={handleDownload} disabled={loading} className="h-9 gap-2 shadow-sm font-medium bg-zinc-900 hover:bg-zinc-800 text-white">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} Download PDF
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-hidden relative flex flex-col md:flex-row">
          {/* Controls Sidebar */}
          <div className="w-full md:w-64 bg-white border-r border-zinc-200 p-4 space-y-4 shrink-0 overflow-y-auto hidden md:block">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-zinc-600 uppercase tracking-wider">TDS Percentage (%)</Label>
              <Input 
                type="number" 
                value={tdsPercentage} 
                onChange={e => setTdsPercentage(Number(e.target.value))} 
                className="font-mono bg-zinc-50"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-zinc-600 uppercase tracking-wider">Retention Percentage (%)</Label>
              <Input 
                type="number" 
                value={retentionPercentage} 
                onChange={e => setRetentionPercentage(Number(e.target.value))} 
                className="font-mono bg-zinc-50"
              />
            </div>
          </div>

          {/* HTML Preview Area */}
          <div className="flex-1 overflow-y-auto p-4 md:p-8 bg-zinc-200 flex justify-center">
            {pdfInput && (
              <div className="bg-white p-8 md:p-12 shadow-lg border border-zinc-300 w-full max-w-[210mm] min-h-[297mm] text-[12px] md:text-[13px] font-sans text-black flex flex-col gap-6">
                 {/* Header */}
                 <div className="flex justify-between items-center border-b-2 border-black pb-4">
                    {companySettings?.logo_url ? (
                      <img src={companySettings.logo_url} alt={companySettings.company_name || "Logo"} className="h-10 md:h-14 object-contain" />
                    ) : <div />}
                    <h1 className="text-xl md:text-2xl font-bold text-[#003399] tracking-wide uppercase">LABOUR BILL - RATE</h1>
                 </div>
                 
                 {/* To / From block */}
                 <div className="grid grid-cols-2 border border-black divide-x divide-black mt-2">
                    <div className="p-3 space-y-1">
                       <div className="font-bold mb-2">To</div>
                       {companySettings?.company_name && <div>{companySettings.company_name}</div>}
                       {companySettings?.reg_address_line1 && <div>{companySettings.reg_address_line1}</div>}
                       {companySettings?.reg_address_line2 && <div>{companySettings.reg_address_line2}</div>}
                       {(companySettings?.reg_city || companySettings?.reg_pincode) && (
                         <div>{[companySettings?.reg_city, companySettings?.reg_pincode].filter(Boolean).join(" ")}</div>
                       )}
                       {companySettings?.reg_state && <div>{companySettings.reg_state}</div>}
                       <div className="pt-4"><span className="font-semibold inline-block w-24">GSTIN</span> {companySettings?.gstin || ""}</div>
                    </div>
                    <div className="p-3 space-y-1">
                       <div className="font-bold mb-2">From</div>
                       <div>{pdfInput.subcontractor.name}</div>
                       <div className="whitespace-pre-wrap">{pdfInput.subcontractor.address}</div>
                       <div className="pt-10"><span className="font-semibold inline-block w-24">Pan Number</span> {pdfInput.subcontractor.pan || "-"}</div>
                    </div>
                 </div>

                 {/* Bill Meta */}
                 <div className="grid grid-cols-3 border border-black divide-x divide-black">
                    <div className="p-2 flex gap-4"><span className="font-bold">Bill No</span> <span>{pdfInput.billNo}</span></div>
                    <div className="p-2 flex gap-4"><span className="font-bold">Bill Date</span> <span>{pdfInput.billDate}</span></div>
                    <div className="p-2 flex gap-4"><span className="font-bold">Billing Period</span> <span>{pdfInput.billingPeriod}</span></div>
                 </div>

                 {/* Main Table */}
                 <table className="w-full border border-black mt-2 text-xs md:text-[13px]">
                    <thead className="bg-[#ADD8E6] text-[#0066CC] border-b border-black">
                       <tr>
                          <th className="border-r border-black p-2 w-12 text-center">SNo</th>
                          <th className="border-r border-black p-2 text-left">Description</th>
                          <th className="border-r border-black p-2 w-16 text-center">UOM</th>
                          <th className="border-r border-black p-2 w-20 text-right">Qty</th>
                          <th className="border-r border-black p-2 w-20 text-right">Rate</th>
                          <th className="p-2 w-24 text-right">Amount</th>
                       </tr>
                    </thead>
                    <tbody className="divide-y divide-black">
                       {pdfInput.rows.map((r, i) => (
                         <tr key={i}>
                           <td className="border-r border-black p-2 text-center">{r.sno}</td>
                           <td className="border-r border-black p-2">{r.description}</td>
                           <td className="border-r border-black p-2 text-center">{r.uom}</td>
                           <td className="border-r border-black p-2 text-right">{r.qty.toLocaleString(undefined, { maximumFractionDigits: 5 })}</td>
                           <td className="border-r border-black p-2 text-right">{r.rate.toLocaleString()}</td>
                           <td className="p-2 text-right">{Math.round(r.amount).toLocaleString()}</td>
                         </tr>
                       ))}
                    </tbody>
                 </table>

                 {/* Totals Table */}
                 <div className="flex justify-end">
                    <table className="w-[60%] border border-black text-xs md:text-[13px]">
                       <tbody className="divide-y divide-black">
                          <tr>
                             <td className="border-r border-black p-2 text-right">Total for Steel only</td>
                             <td className="p-2 text-right w-24">{Math.round(pdfInput.steelTotal || 0).toLocaleString()}</td>
                          </tr>
                          <tr>
                             <td className="border-r border-black p-2 text-right">Total for Concrete only</td>
                             <td className="p-2 text-right">{Math.round(pdfInput.concreteTotal || 0).toLocaleString()}</td>
                          </tr>
                          <tr>
                             <td className="border-r border-black p-2 text-right">Total for Mould only</td>
                             <td className="p-2 text-right">{Math.round(pdfInput.mouldTotal || 0).toLocaleString()}</td>
                          </tr>
                          <tr>
                             <td className="border-r border-black p-2 text-right font-bold">Sub Total</td>
                             <td className="p-2 text-right font-bold">{Math.round(pdfInput.subTotal || 0).toLocaleString()}</td>
                          </tr>
                          <tr>
                             <td className="border-r border-black p-2 text-right flex items-center justify-end gap-2">
                                TDS 
                                <Input 
                                   type="number" 
                                   value={tdsPercentage} 
                                   onChange={(e) => setTdsPercentage(Number(e.target.value))} 
                                   className="w-14 h-6 px-1 text-right text-xs inline-block border-zinc-400 font-mono focus-visible:ring-1 focus-visible:ring-black" 
                                /> 
                                %
                             </td>
                             <td className="p-2 text-right">{Math.round(pdfInput.tdsAmount || 0).toLocaleString()}</td>
                          </tr>
                          <tr>
                             <td className="border-r border-black p-2 text-right flex items-center justify-end gap-2">
                                Retention 
                                <Input 
                                   type="number" 
                                   value={retentionPercentage} 
                                   onChange={(e) => setRetentionPercentage(Number(e.target.value))} 
                                   className="w-14 h-6 px-1 text-right text-xs inline-block border-zinc-400 font-mono focus-visible:ring-1 focus-visible:ring-black" 
                                /> 
                                %
                             </td>
                             <td className="p-2 text-right">{Math.round(pdfInput.retentionAmount || 0).toLocaleString()}</td>
                          </tr>
                          <tr>
                             <td className="border-r border-black p-2 text-right">Round off</td>
                             <td className="p-2 text-right">{pdfInput.roundOff.toFixed(2)}</td>
                          </tr>
                          <tr>
                             <td className="border-r border-black p-2 text-right font-bold text-sm">Grand Total</td>
                             <td className="p-2 text-right font-bold text-sm">Rs {Math.round(pdfInput.grandTotal || 0).toLocaleString()}</td>
                          </tr>
                       </tbody>
                    </table>
                 </div>

                 {/* Words row */}
                 <div className="flex border border-black">
                    <div className="font-bold p-2 border-r border-black w-48 shrink-0">Grand Total (in words)</div>
                    <div className="font-bold p-2 flex-1">{pdfInput.grandTotal ? numberToWordsINR(pdfInput.grandTotal) : ""}</div>
                 </div>

                 {/* Signatures */}
                 <div className="grid grid-cols-3 border border-black mt-auto h-24 items-end text-center font-bold pb-2">
                    <div className="border-r border-black h-full flex items-end justify-center pb-2">In Charge Signatory</div>
                    <div className="border-r border-black h-full flex items-end justify-center pb-2">Sub-Contractor Signatory</div>
                    <div className="h-full flex items-end justify-center pb-2">Authorized Signatory</div>
                 </div>

              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
