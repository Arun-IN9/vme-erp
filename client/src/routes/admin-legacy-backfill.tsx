import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { Database, Play, CheckCircle2 } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin-legacy-backfill")({
  head: () => ({ meta: [{ title: "Legacy WO Backfill · Precast ERP" }] }),
  component: LegacyBackfillPage,
});

function LegacyBackfillPage() {
  const qc = useQueryClient();
  const [isProcessing, setIsProcessing] = useState(false);

  // Fetch Unmatched Logs
  const { data: unmatchedLogs = [], isLoading } = useQuery({
    queryKey: ["unmatched_logs"],
    queryFn: async () => {
      const [nmr, rate, mach] = await Promise.all([
        supabase.from("site_daily_nmr_reports").select("*, contractor:subcontractor_master(company_name), worker:site_daily_nmr_labour(worker_name)").is("wo_id", null),
        supabase.from("site_daily_rate_reports").select("*, contractor:subcontractor_master(company_name), work:site_daily_rates(type_of_work)").is("wo_id", null),
        supabase.from("site_daily_machinery_logs").select("*, supplier:subcontractor_master(company_name), machine:site_daily_machinery(machinery_type)").is("wo_id", null)
      ]);

      const logs: any[] = [];
      (nmr.data || []).forEach((r: any) => logs.push({ ...r, _type: "NMR", _contractor: r.contractor?.company_name, _desc: r.worker?.worker_name, _qty: r.qty }));
      (rate.data || []).forEach((r: any) => logs.push({ ...r, _type: "Rate Work", _contractor: r.contractor?.company_name, _desc: r.work?.type_of_work, _qty: r.qty }));
      (mach.data || []).forEach((r: any) => logs.push({ ...r, _type: "Machinery", _contractor: r.supplier?.company_name, _desc: r.machine?.machinery_type, _qty: r.qty }));
      
      return logs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }
  });

  const handleAutoMatch = async () => {
    setIsProcessing(true);
    let matchedCount = 0;
    try {
      // Fetch all active WOs with lines
      const { data: wos } = await (supabase as any).from("work_orders").select("*, lines:work_order_lines(*)").eq("status", "Active");
      if (!wos || wos.length === 0) {
        toast.error("No active Work Orders found to match against.");
        setIsProcessing(false);
        return;
      }

      for (const log of unmatchedLogs) {
        const contractorId = log.contractor_id || log.machinery_supplier_id;
        
        // Find a matching WO
        const matchingWo = wos.find((wo: any) => 
          wo.wo_type === log._type && 
          wo.contractor_id === contractorId && 
          new Date(log.date) >= new Date(wo.valid_from) && 
          new Date(log.date) <= new Date(wo.valid_to)
        );

        if (matchingWo && matchingWo.lines && matchingWo.lines.length > 0) {
          // Find best line match based on name or just use the first line for now if there's only one.
          // Since legacy entries might not map 1:1 to a specific WO line name easily, we pick the first line or try exact match.
          let matchingLine = matchingWo.lines.find((l: any) => l.work_type_name.toLowerCase() === log._desc?.toLowerCase());
          if (!matchingLine) matchingLine = matchingWo.lines[0]; // fallback

          if (matchingLine) {
            let table = "";
            if (log._type === "NMR") table = "site_daily_nmr_reports";
            if (log._type === "Rate Work") table = "site_daily_rate_reports";
            if (log._type === "Machinery") table = "site_daily_machinery_logs";

            // Update log with WO
            await (supabase as any).from(table).update({
              wo_id: matchingWo.id,
              wo_line_id: matchingLine.id
            }).eq("id", log.id);

            // Update WO Line used quantities
            await (supabase as any).from("work_order_lines").update({
              used_qty: Number(matchingLine.used_qty || 0) + Number(log.qty || 0),
              used_value: Number(matchingLine.used_value || 0) + Number(log.amount || 0)
            }).eq("id", matchingLine.id);

            matchedCount++;
          }
        }
      }

      toast.success(`Successfully matched ${matchedCount} legacy records to Work Orders.`);
      qc.invalidateQueries({ queryKey: ["unmatched_logs"] });
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "An error occurred during auto-matching.");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-65px)] bg-gray-50/50">
      <PageHeader
        title="Legacy Backfill"
        subtitle="Link historical daily entries to Work Orders"
        actions={
          <Button onClick={handleAutoMatch} disabled={isProcessing || unmatchedLogs.length === 0} className="gap-2">
            {isProcessing ? "Processing..." : <><Play className="h-4 w-4" /> Auto-Match Records</>}
          </Button>
        }
      />
      <div className="flex-1 p-6 overflow-auto max-w-[1400px] mx-auto w-full">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
          <Card>
            <CardHeader className="py-4">
              <CardTitle className="text-xl">{unmatchedLogs.length}</CardTitle>
              <CardDescription>Unmatched Records</CardDescription>
            </CardHeader>
          </Card>
          <Card className="md:col-span-2">
            <CardHeader className="py-4">
              <CardTitle className="text-sm">How Auto-Match Works</CardTitle>
              <CardDescription className="text-xs">
                The script will search for an Active Work Order that matches the Contractor, Entry Type, and Date of the historical entry. 
                If a confident match is found, the entry is linked and the WO utilized balance is updated. Records that predate any WO remain untracked as "Legacy — No WO".
              </CardDescription>
            </CardHeader>
          </Card>
        </div>

        <Card>
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Contractor</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Qty</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8">Loading...</TableCell></TableRow>
              ) : unmatchedLogs.map((log: any) => (
                <TableRow key={log.id}>
                  <TableCell className="text-xs font-mono">{log.date}</TableCell>
                  <TableCell><Badge variant="outline">{log._type}</Badge></TableCell>
                  <TableCell>{log._contractor || "-"}</TableCell>
                  <TableCell>{log._desc || "-"}</TableCell>
                  <TableCell>{log._qty}</TableCell>
                  <TableCell><Badge variant="secondary">Legacy — No WO</Badge></TableCell>
                </TableRow>
              ))}
              {!isLoading && unmatchedLogs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                    <CheckCircle2 className="h-8 w-8 mx-auto mb-2 text-green-500 dark:text-green-400" />
                    All records are successfully matched to Work Orders.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
      </div>
    </div>
  );
}
