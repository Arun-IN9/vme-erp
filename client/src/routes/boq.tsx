import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/boq")({
  head: () => ({ meta: [{ title: "BOQ · Precast ERP" }] }),
  component: BoqPage,
});

const concrete = [
  { grade: "M35", vol: 184.2, rate: 6800, cost: 184.2*6800 },
  { grade: "M40", vol: 246.8, rate: 7100, cost: 246.8*7100 },
  { grade: "M45", vol: 92.4, rate: 7450, cost: 92.4*7450 },
  { grade: "M50", vol: 38.6, rate: 7900, cost: 38.6*7900 },
];
const steel = [
  { dia: "8 mm", wt: 8.4, rate: 62000 },
  { dia: "10 mm", wt: 14.2, rate: 62100 },
  { dia: "12 mm", wt: 22.6, rate: 62500 },
  { dia: "16 mm", wt: 28.1, rate: 61800 },
  { dia: "20 mm", wt: 18.4, rate: 61500 },
  { dia: "25 mm", wt: 6.2, rate: 61200 },
];
const embedded = [
  { item: "Cast-in Insert M16", qty: 1840, unit: "Nos", rate: 145 },
  { item: "Cast-in Insert M20", qty: 420, unit: "Nos", rate: 210 },
  { item: "Corrugated Pipe Ø60", qty: 720, unit: "Mtr", rate: 95 },
  { item: "Wire Loop Anchor", qty: 1240, unit: "Nos", rate: 85 },
  { item: "Shear Key Plate", qty: 380, unit: "Nos", rate: 320 },
];

function BoqPage() {
  const totalConc = concrete.reduce((s,x)=>s+x.cost,0);
  const totalSteel = steel.reduce((s,x)=>s+x.wt*x.rate*1000,0)/1000;
  return (
    <div>
      <PageHeader title="Bill of Quantities" />
      <div className="p-6 space-y-5">
        <div className="flex flex-wrap gap-2">
          <Select defaultValue="all"><SelectTrigger className="w-44 h-9 bg-card border-border"><SelectValue/></SelectTrigger>
            <SelectContent><SelectItem value="all">Entire Project</SelectItem><SelectItem value="floor">Floor Wise</SelectItem><SelectItem value="elem">Element Type</SelectItem></SelectContent></Select>
          <Select defaultValue="all-fl"><SelectTrigger className="w-32 h-9 bg-card border-border"><SelectValue/></SelectTrigger>
            <SelectContent><SelectItem value="all-fl">All Floors</SelectItem><SelectItem value="l1">L1</SelectItem><SelectItem value="l2">L2</SelectItem><SelectItem value="l3">L3</SelectItem></SelectContent></Select>
          <Select defaultValue="all-et"><SelectTrigger className="w-40 h-9 bg-card border-border"><SelectValue/></SelectTrigger>
            <SelectContent><SelectItem value="all-et">All Types</SelectItem><SelectItem value="wall">Wall</SelectItem><SelectItem value="slab">Slab</SelectItem><SelectItem value="beam">Beam</SelectItem><SelectItem value="col">Column</SelectItem><SelectItem value="stair">Stair</SelectItem></SelectContent></Select>
        </div>

        <div className="grid md:grid-cols-3 gap-3">
          <StatCard label="Concrete Total" value={`${concrete.reduce((s,x)=>s+x.vol,0).toFixed(1)} m³`} hint={`₹${(totalConc/1e5).toFixed(2)} L`} accent="accent" />
          <StatCard label="Steel Total" value={`${steel.reduce((s,x)=>s+x.wt,0).toFixed(1)} MT`} hint={`₹${(totalSteel/1e5).toFixed(2)} L`} />
          <StatCard label="Embedded Items" value={embedded.reduce((s,x)=>s+x.qty,0).toLocaleString()} hint={`${embedded.length} line items`} />
        </div>

        <Tabs defaultValue="concrete">
          <TabsList>
            <TabsTrigger value="concrete">Concrete</TabsTrigger>
            <TabsTrigger value="steel">Steel</TabsTrigger>
            <TabsTrigger value="embedded">Embedded</TabsTrigger>
          </TabsList>
          <TabsContent value="concrete">
            <Table head={["Grade","Volume (m³)","Rate (₹/m³)","Amount (₹)"]} rows={concrete.map(c=>[c.grade,c.vol.toFixed(2),c.rate.toLocaleString("en-IN"),c.cost.toLocaleString("en-IN")])} />
          </TabsContent>
          <TabsContent value="steel">
            <Table head={["Diameter","Weight (MT)","Rate (₹/MT)","Amount (₹)"]} rows={steel.map(s=>[s.dia,s.wt.toFixed(2),s.rate.toLocaleString("en-IN"),(s.wt*s.rate*1000).toLocaleString("en-IN")])} />
          </TabsContent>
          <TabsContent value="embedded">
            <Table head={["Item","Qty","Unit","Rate (₹)","Amount (₹)"]} rows={embedded.map(e=>[e.item,e.qty,e.unit,e.rate.toLocaleString("en-IN"),(e.qty*e.rate).toLocaleString("en-IN")])} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function Table({head,rows}:{head:string[],rows:(string|number)[][]}) {
  return (
    <div className="border border-border rounded-sm bg-card overflow-x-auto mt-3">
      <table className="w-full text-sm">
        <thead className="bg-muted/30 border-b border-border"><tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
          {head.map((h,i)=><th key={h} className={i===0?"text-left px-4 py-2.5":"text-right px-4"}>{h}</th>)}
        </tr></thead>
        <tbody>{rows.map((r,i)=>(
          <tr key={i} className="border-b border-border/60 hover:bg-accent/5">
            {r.map((c,j)=><td key={j} className={j===0?"px-4 py-2.5 font-medium":"text-right px-4 tabular"}>{c}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
