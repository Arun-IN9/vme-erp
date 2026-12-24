import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { FileText, FileSpreadsheet, FileImage, FileSignature } from "lucide-react";

export const Route = createFileRoute("/documents")({
  head: () => ({ meta: [{ title: "Documents · Precast ERP" }] }),
  component: () => {
    const docs = [
      { name:"PR-2401 · GA Drawings R3", type:"Drawing", proj:"PR-2401", ver:"v3", by:"A. Mehta", date:"2025-11-05" },
      { name:"BBS · L2 Slabs", type:"BBS", proj:"PR-2401", ver:"v2", by:"System", date:"2025-11-05" },
      { name:"QC Report · W-101 Post-Pour", type:"QC", proj:"PR-2401", ver:"v1", by:"P. Rao", date:"2025-11-07" },
      { name:"Invoice · RA-042", type:"Invoice", proj:"PR-2401", ver:"v1", by:"Billing", date:"2025-11-06" },
      { name:"DN-1102 · Delivery Note", type:"Delivery", proj:"PR-2401", ver:"v1", by:"Dispatch", date:"2025-11-08" },
      { name:"Erection Checklist · L1", type:"Checklist", proj:"PR-2401", ver:"v1", by:"Site", date:"2025-11-08" },
    ];
    const icon = (t:string) => {
      if (t==="Drawing") return FileImage;
      if (t==="BBS") return FileSpreadsheet;
      if (t==="Invoice"||t==="Delivery") return FileSignature;
      return FileText;
    };
    return (
      <div>
        <PageHeader title="Document Management" />
        <div className="p-6 space-y-5">
          <div className="grid md:grid-cols-4 gap-3">
            <StatCard label="Total Documents" value="1,284"/>
            <StatCard label="Drawings" value={384} accent="accent"/>
            <StatCard label="QC Reports" value={186}/>
            <StatCard label="Invoices" value={42} accent="green"/>
          </div>
          <div className="border border-border rounded-sm bg-card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 border-b border-border"><tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                <th className="text-left px-4 py-2.5">Document</th><th className="text-left">Type</th><th className="text-left">Project</th><th className="text-left">Version</th><th className="text-left">Uploaded By</th><th className="text-left px-4">Date</th>
              </tr></thead>
              <tbody>{docs.map((d,i)=>{
                const I = icon(d.type);
                return (
                  <tr key={i} className="border-b border-border/60 hover:bg-accent/5">
                    <td className="px-4 py-2.5 flex items-center gap-2"><I className="h-4 w-4 text-primary"/>{d.name}</td>
                    <td><span className="mono text-xs uppercase tracking-wider text-muted-foreground">{d.type}</span></td>
                    <td className="mono text-xs">{d.proj}</td>
                    <td className="mono text-xs text-primary">{d.ver}</td>
                    <td>{d.by}</td>
                    <td className="mono text-xs px-4 text-muted-foreground">{d.date}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </div>
      </div>
    );
  },
});
