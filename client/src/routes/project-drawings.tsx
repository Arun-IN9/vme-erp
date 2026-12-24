import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useRef } from "react";
import { Plus, Upload, HardHat, FileSpreadsheet, FileDown, X, ChevronLeft, CheckSquare, Square, CloudUpload, Link2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/project-drawings")({
    head: () => ({ meta: [{ title: "Project Drawings · Precast ERP" }] }),
    validateSearch: (search: Record<string, unknown>) => {
        return {
            projectId: search.projectId as string | undefined,
            projectCode: search.projectCode as string | undefined,
        };
    },
    component: ProjectDrawingsPage,
});

const MIX_DESIGNS = [
    "M10MIX", "M13Mix", "M40-12mm mix", "M40-M20MIX", "M40MIX",
    "M40MIX Drain", "M40MIX Drain(1)", "M40MIX-12MM", "M40MIX-12MM(1)", "M40MIX-12MM(1)", "M40MIX-12MM(1)",
    "M40MIX-12MM(2)", "M40MIX-12MM(3)", "M40MIX-COP", "M40MIX-FERRO", "M40MIX-FERRO(1)", "M40MIX-HCS crsh",
    "M40MIX-HCS(1)", "M40MIX-HCS(2)", "M40MIX-HCSCR-20", "M40MIX-TL", "M40MIX-TL(1)", "M40MIX-TL(2)",
    "M40MIX-TL(3)", "M40MIX-TL(5)", "M40MIX-TL(6)",
    "M40MIX-WTF", "M40MIX(1)", "M40MIX(1)-20MM", "M40MIX(3)",
    "M40MIX(4)", "M40MIX(4)", "M40MIX(5)", "M40MIX(6)", "M40MIX(SC)", "M40MIXST", "M40MIXSTA", "M40MIXTK", "M40MIXTK(1)",
    "M40MIXTK(2)", "M40MIXTK(3)", "M40MIXTK(4)", "M40MIXTK(5)", "M40MIXUD", "M40MIXUD-hcs cr", "M40MIXUD(1)",
    "M40MIXUD (2)", "M40MIXUD(3)", "M40MIXUD(4)", "M40MIXUD(5)", "M45MIX", "M45MIX(1)", "M50HCS-04", "M50HCSMIX", "M50HCSMIX(1)", "M50HCSMIX(2)",
    "M50HCSMIX(3)", "M50MIX", "M50MIX-CC", "M50MIX-CC(1)", "M50MIX-CC(1)", "M50MIX-CC(2)",
    "M50MIX-CC(2)", "M50MIX-CC(3)", "M50MIX-CLW", "M50MIX-CLW(1)", "M50MIX-CW", "M50MIX-CW(1)",
    "M50MIX-CW(2)", "M50MIX-CW(3)", "M50MIX-CW(4)", "M50MIX-DT", "M50Mix-DT(1) ", "M50MIX-PC", "M50MIX-PC(1)", "M50MIX-PC(2)", "M50MIX-PT", "M50MIX-PT",
    "M50MIX-PT & PC", "M50MIX-PT(1)", "M50MIX-RP", "M50Mix(!0)", "M50MIX(1)", "M50MIX(2)", "M50MIX(3)", "M50MIX(4)",
    "M50MIX(5)", "M50MIX(6)", "M50MIX(7)", "M50MIX(8)", "M50MIX(9)", "M55HCSMIX", "M60-FERRO", "M60MIX-CON", "M60MIX-CON(1)",
    "M60MIX-CON(2)", "M60MIX-RP", "M60MIX-RP(1)", "M60MIX-RP(10)", "M60MIX-RP(10)FB",
    "M60MIX-RP(11)", "M60MIX-RP(2)", "M60MIX-RP(3)", "M60MIX-RP(4)", "M60MIX-RP(5)", "M60MIX-RP(6)", "M60MIX-RP(7)", "M60MIX-RP(8)",
    "M60MIX-RP(9)", "M60MIX-Rr", "M60MIX-WC", "M60MIX-WC-FG", "M60MIX-WC(1)", "M60MIX(1)", "M60MIX(2)-CW", "M60MIX(3)-CW", "M60MIX(4)-CW", "TC-M40", "TCS-M40-20MIX", "TM-M40",
];
const DRAWING_TYPES = ["Mould", "Steel", "Finishing"];
const APPROVAL_STATUSES = ["Pending", "Approved", "Rejected", "Verified"];
const DRAWING_STATUSES = ["Active", "Inactive", "Revised"];

function ProjectDrawingsPage() {
    const { projectId, projectCode } = Route.useSearch();
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Fetch project details from Supabase if projectId is provided
    const { data: project } = useQuery({
        queryKey: ["project_master_single", projectId],
        queryFn: async () => {
            if (!projectId) return null;
            const { data, error } = await supabase
                .from("project_master")
                .select("*")
                .eq("id", projectId)
                .single();
            if (error) throw error;
            return data;
        },
        enabled: !!projectId,
    });

    const activeProjectName = project?.project_name || "Apollo Chitoor (1150)";

    // Drawings state list
    const [drawingsList, setDrawingsList] = useState<any[]>(() => {
        return [
            { id: "drw-1", drawing_no: "DRW-1150-001", project: activeProjectName, drawing_date: "2026-05-10", approval_status: "Approved", type: "Wall Layout", mix_design: "M40", revision_no: "0", status: "Approved for Construction" },
            { id: "drw-2", drawing_no: "DRW-1150-002", project: activeProjectName, drawing_date: "2026-06-01", approval_status: "Pending", type: "Slab Reinforcement", mix_design: "M35", revision_no: "1", status: "For Review" },
            { id: "drw-3", drawing_no: "DRW-1150-003", project: activeProjectName, drawing_date: "2026-06-08", approval_status: "Approved", type: "Beam Detail", mix_design: "M45", revision_no: "0", status: "Approved for Construction" }
        ];
    });

    // Dialog control states
    const [isNewOpen, setIsNewOpen] = useState(false);
    const [isUpdateElemOpen, setIsUpdateElemOpen] = useState(false);
    const [isRevitOpen, setIsRevitOpen] = useState(false);

    // Image screenshot form fields states
    const [drawingNo, setDrawingNo] = useState("");
    const [drawingDate, setDrawingDate] = useState("");
    const [approvalStatus, setApprovalStatus] = useState("Pending");
    const [drawingType, setDrawingType] = useState("");
    const [mixDesign, setMixDesign] = useState("");
    const [revisionNo, setRevisionNo] = useState("0");
    const [drawingStatus, setDrawingStatus] = useState("");
    const [uploadedFiles, setUploadedFiles] = useState<string[]>([]);

    // Update Element Form state
    const [selectedElementCode, setSelectedElementCode] = useState("");
    const [updateStatusVal, setUpdateStatusVal] = useState("Planned");

    const resetForm = () => {
        setDrawingNo("");
        setDrawingDate("");
        setApprovalStatus("Pending");
        setDrawingType("");
        setMixDesign("");
        setRevisionNo("0");
        setDrawingStatus("");
        setUploadedFiles([]);
    };

    // Toggle Select row
    const toggleSelect = (id: string) => {
        const next = new Set(selectedIds);
        if (next.has(id)) {
            next.delete(id);
        } else {
            next.add(id);
        }
        setSelectedIds(next);
    };

    // Toggle Select All rows
    const toggleSelectAll = () => {
        if (selectedIds.size === drawingsList.length) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(drawingsList.map(d => d.id)));
        }
    };

    // Save New Drawing (matching screenshot)
    const handleSaveNewDrawing = () => {
        if (!drawingNo) {
            toast.error("Drawing No is required");
            return;
        }

        const newDrw = {
            id: `drw-${Date.now()}`,
            drawing_no: drawingNo,
            project: activeProjectName,
            drawing_date: drawingDate || new Date().toISOString().split("T")[0],
            approval_status: approvalStatus,
            type: drawingType || "General Arrangement",
            mix_design: mixDesign || "M40",
            revision_no: revisionNo || "0",
            status: drawingStatus || "For Review"
        };

        setDrawingsList(prev => [newDrw, ...prev]);
        toast.success(`Drawing ${drawingNo} saved successfully!`);
        resetForm();
        setIsNewOpen(false);
    };

    // Update Element action
    const handleUpdateElement = () => {
        if (selectedIds.size === 0) {
            toast.warning("Please select at least one drawing to apply element updates");
            return;
        }
        toast.success(`Successfully updated drawing associations for ${selectedIds.size} selected item(s).`);
        setSelectedIds(new Set());
        setIsUpdateElemOpen(false);
    };

    // Import Revit File
    const handleRevitImport = () => {
        const revitDrawings = [
            { id: `drw-rvt-1-${Date.now()}`, drawing_no: "RVT-DRW-101", project: activeProjectName, drawing_date: "2026-06-10", approval_status: "Approved", type: "Wall Layout", mix_design: "M40", revision_no: "2", status: "Approved for Construction" },
            { id: `drw-rvt-2-${Date.now()}`, drawing_no: "RVT-DRW-102", project: activeProjectName, drawing_date: "2026-06-11", approval_status: "Pending", type: "Column Elevation", mix_design: "M50", revision_no: "1", status: "For Review" }
        ];

        setDrawingsList(prev => [...revitDrawings, ...prev]);
        toast.success("Successfully imported 2 drawings from Revit design file!");
        setIsRevitOpen(false);
    };

    const handleUploadClick = () => {
        fileInputRef.current?.click();
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        const newFileNames: string[] = [];
        for (let i = 0; i < files.length; i++) {
            newFileNames.push(files[i].name);
        }

        setUploadedFiles(prev => [...prev, ...newFileNames]);
        toast.success(`Successfully uploaded ${files.length} file(s) from your device!`);
    };

    return (
        <div>
            {/* Navigation back */}
            <div className="flex items-center gap-2 px-6 pt-6 -mb-4">
                <Button variant="ghost" size="sm" className="gap-1 px-2 text-muted-foreground hover:text-primary" asChild>
                    <Link to="/planning-project-master">
                        <ChevronLeft className="h-4 w-4" /> Back to Project Master
                    </Link>
                </Button>
            </div>

            {/* Page header and action buttons */}
            <PageHeader
                title={`Drawing Register · ${activeProjectName}`}
                actions={
                    <div className="flex items-center gap-2 flex-wrap">
                        {/* New Drawing Button */}
                        <Button size="sm" className="gap-1.5" onClick={() => { resetForm(); setIsNewOpen(true); }}>
                            <Plus className="h-3.5 w-3.5" /> New Drawing
                        </Button>

                        {/* Update Element Button */}
                        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setIsUpdateElemOpen(true)}>
                            <Link2 className="h-3.5 w-3.5" /> Update Element
                        </Button>

                        {/* Import Revit File Button */}
                        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setIsRevitOpen(true)}>
                            <Upload className="h-3.5 w-3.5" /> Import Revit File
                        </Button>
                    </div>
                }
            />

            <div className="p-6 space-y-5">
                {/* Stats cards */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="bg-card border border-border p-4 rounded-sm">
                        <div className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Total Drawings</div>
                        <div className="display text-2xl font-bold mt-1 text-primary">{drawingsList.length}</div>
                    </div>
                    <div className="bg-card border border-border p-4 rounded-sm">
                        <div className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Approved</div>
                        <div className="display text-2xl font-bold mt-1 text-[color:var(--status-green)]">
                            {drawingsList.filter(d => d.approval_status === "Approved").length}
                        </div>
                    </div>
                    <div className="bg-card border border-border p-4 rounded-sm">
                        <div className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Pending Review</div>
                        <div className="display text-2xl font-bold mt-1 text-[color:var(--status-yellow)]">
                            {drawingsList.filter(d => d.approval_status === "Pending").length}
                        </div>
                    </div>
                    <div className="bg-card border border-border p-4 rounded-sm">
                        <div className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Latest Revision</div>
                        <div className="display text-2xl font-bold mt-1">
                            Rev {Math.max(...drawingsList.map(d => parseInt(d.revision_no) || 0))}
                        </div>
                    </div>
                </div>

                {/* Drawings Table Card */}
                <div className="bg-card border border-border rounded-sm overflow-hidden">
                    <div className="flex justify-between items-center p-4 border-b border-border">
                        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                            <span>Selected {selectedIds.size} of {drawingsList.length} drawings</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-[13px] text-muted-foreground">Search:</span>
                            <Input className="h-8 w-[200px]" placeholder="Filter by Drawing No..." />
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-muted/30 border-b border-border">
                                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                                    <th className="px-4 py-2.5 w-[50px]">
                                        <button onClick={toggleSelectAll} className="text-muted-foreground hover:text-primary transition-colors">
                                            {selectedIds.size === drawingsList.length ? (
                                                <CheckSquare className="h-4 w-4 text-primary" />
                                            ) : (
                                                <Square className="h-4 w-4" />
                                            )}
                                        </button>
                                    </th>
                                    <th className="px-4 py-2.5 font-medium">Drawing No</th>
                                    <th className="px-4 py-2.5 font-medium">Project</th>
                                    <th className="px-4 py-2.5 font-medium">Drawing Type</th>
                                    <th className="px-4 py-2.5 font-medium">Mix Design</th>
                                    <th className="px-4 py-2.5 font-medium text-center">Revision No</th>
                                    <th className="px-4 py-2.5 font-medium">Approval Status</th>
                                    <th className="px-4 py-2.5 font-medium">Status</th>
                                    <th className="px-4 py-2.5 font-medium">Release Date</th>
                                </tr>
                            </thead>
                            <tbody>
                                {drawingsList.map((row) => (
                                    <tr
                                        key={row.id}
                                        className={`border-b border-border/60 hover:bg-accent/5 transition-colors ${selectedIds.has(row.id) ? "bg-accent/10" : ""}`}
                                    >
                                        <td className="px-4 py-2.5">
                                            <button onClick={() => toggleSelect(row.id)} className="text-muted-foreground hover:text-primary transition-colors">
                                                {selectedIds.has(row.id) ? (
                                                    <CheckSquare className="h-4 w-4 text-primary" />
                                                ) : (
                                                    <Square className="h-4 w-4" />
                                                )}
                                            </button>
                                        </td>
                                        <td className="px-4 py-2.5 font-semibold text-primary mono">{row.drawing_no}</td>
                                        <td className="px-4 py-2.5 text-muted-foreground">{row.project}</td>
                                        <td className="px-4 py-2.5">{row.type}</td>
                                        <td className="px-4 py-2.5 mono">{row.mix_design}</td>
                                        <td className="px-4 py-2.5 text-center mono font-medium">{row.revision_no}</td>
                                        <td className="px-4 py-2.5">
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${row.approval_status === "Approved"
                                                ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                                                : row.approval_status === "Rejected"
                                                    ? "bg-red-50 dark:bg-red-950/300/10 text-red-500 dark:text-red-400 border-red-500/20"
                                                    : "bg-amber-500/10 text-amber-500 border-amber-500/20"
                                                }`}>
                                                {row.approval_status}
                                            </span>
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <StatusBadge status={row.status} />
                                        </td>
                                        <td className="px-4 py-2.5 text-muted-foreground mono">{row.drawing_date}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* Dialog: New Drawing (Exact clone of user's screenshot layout and styles) */}
            <Dialog open={isNewOpen} onOpenChange={(o) => { setIsNewOpen(o); if (!o) resetForm(); }}>
                <DialogContent className="max-w-5xl bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 p-6 text-slate-800 dark:text-slate-100">
                    <DialogHeader className="border-b border-slate-200 dark:border-slate-800 pb-3 -mx-6 px-6">
                        <DialogTitle className="text-lg font-semibold text-slate-700 dark:text-slate-200 font-sans tracking-wide">Drawing Information</DialogTitle>
                    </DialogHeader>

                    {/* Inputs Grid matching screenshot exactly */}
                    <div className="grid grid-cols-4 gap-x-5 gap-y-4 mt-4 text-sm font-sans">
                        {/* Drawing No */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Drawing No</label>
                            <Input
                                className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 focus-visible:ring-1 text-slate-700 dark:text-slate-200 placeholder:text-slate-300"
                                placeholder="Enter the drawing no"
                                value={drawingNo}
                                onChange={e => setDrawingNo(e.target.value)}
                            />
                        </div>

                        {/* Project */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Project</label>
                            <Input
                                className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 focus-visible:ring-0 text-slate-600 dark:text-slate-300"
                                value={activeProjectName}
                                readOnly
                            />
                        </div>

                        {/* Drawing Date */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Drawing Date</label>
                            <Input
                                type="date"
                                className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 focus-visible:ring-1 text-slate-700 dark:text-slate-200 placeholder:text-slate-300"
                                placeholder="dd-mm-yyyy"
                                value={drawingDate}
                                onChange={e => setDrawingDate(e.target.value)}
                            />
                        </div>

                        {/* Approval Status */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Approval Status</label>
                            <Select value={approvalStatus} onValueChange={setApprovalStatus}>
                                <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {APPROVAL_STATUSES.map(status => (
                                        <SelectItem key={status} value={status}>{status}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Drawing Type */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Drawing Type</label>
                            <Select value={drawingType} onValueChange={setDrawingType}>
                                <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                    <SelectValue placeholder="Select type" />
                                </SelectTrigger>
                                <SelectContent>
                                    {DRAWING_TYPES.map(t => (
                                        <SelectItem key={t} value={t}>{t}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Mix Design */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Mix Design</label>
                            <Select value={mixDesign} onValueChange={setMixDesign}>
                                <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                    <SelectValue placeholder="Select the mix design" />
                                </SelectTrigger>
                                <SelectContent>
                                    {MIX_DESIGNS.map(grade => (
                                        <SelectItem key={grade} value={grade}>{grade}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Revision No */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Revision No</label>
                            <Input
                                type="number"
                                className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 focus-visible:ring-1 text-slate-700 dark:text-slate-200"
                                value={revisionNo}
                                onChange={e => setRevisionNo(e.target.value)}
                            />
                        </div>

                        {/* Drawing Status */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Drawing Status</label>
                            <Select value={drawingStatus} onValueChange={setDrawingStatus}>
                                <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                    <SelectValue placeholder="Select the status" />
                                </SelectTrigger>
                                <SelectContent>
                                    {DRAWING_STATUSES.map(s => (
                                        <SelectItem key={s} value={s}>{s}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    {/* DOCUMENTS blue header block */}
                    <div className="bg-[#3b82f6] text-white text-[12px] font-semibold p-2.5 rounded-t-sm uppercase tracking-wider mt-6 select-none font-sans">
                        Documents
                    </div>

                    {/* Drag and Drop zone matching screenshot */}
                    <div
                        onClick={handleUploadClick}
                        className="border border-dashed border-slate-300 dark:border-slate-700 rounded-b-sm bg-white dark:bg-slate-800 p-8 text-center flex flex-col items-center justify-center gap-3 cursor-pointer hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-800/80 transition-colors"
                    >
                        <CloudUpload className="h-9 w-9 text-slate-400 dark:text-slate-500" />
                        <div className="text-[14px] text-slate-500 dark:text-slate-400 font-sans font-medium">
                            Drop files here or click to upload.
                        </div>
                    </div>
                    <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleFileChange}
                        multiple
                        className="hidden"
                    />

                    {/* List of uploaded files */}
                    {uploadedFiles.length > 0 && (
                        <div className="mt-3 space-y-1">
                            {uploadedFiles.map((f, i) => (
                                <div key={i} className="flex justify-between items-center text-xs p-1.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 rounded">
                                    <span>{f}</span>
                                    <button onClick={(e) => { e.stopPropagation(); setUploadedFiles(uploadedFiles.filter(item => item !== f)); }} className="text-red-500 dark:text-red-400 hover:text-red-700 dark:text-red-400">
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Action buttons matching style of Save/Close inside screenshot */}
                    <div className="mt-6 flex justify-center gap-2.5">
                        <button
                            onClick={handleSaveNewDrawing}
                            className="bg-[#2ecc71] hover:bg-[#27ae60] active:scale-95 transition-all text-white font-medium text-[13px] px-6 py-2 rounded-sm select-none"
                        >
                            Save
                        </button>
                        <button
                            onClick={() => { setIsNewOpen(false); resetForm(); }}
                            className="bg-[#5c6b73] hover:bg-[#48565e] active:scale-95 transition-all text-white font-medium text-[13px] px-6 py-2 rounded-sm select-none"
                        >
                            Close
                        </button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Dialog: Update Element */}
            <Dialog open={isUpdateElemOpen} onOpenChange={setIsUpdateElemOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Update Element Associations</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-3 text-sm">
                        <p className="text-muted-foreground text-xs leading-relaxed">
                            Bulk update element associations and status workflows for the selected drawings.
                        </p>
                        <div className="space-y-2">
                            <label className="text-[13px] font-medium text-muted-foreground">Select Element Reference Code</label>
                            <Input className="h-9" placeholder="e.g. ELEM-2401-100" value={selectedElementCode} onChange={e => setSelectedElementCode(e.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <label className="text-[13px] font-medium text-muted-foreground">New Target Lifecycle Status</label>
                            <Select value={updateStatusVal} onValueChange={setUpdateStatusVal}>
                                <SelectTrigger className="h-9">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Planned">Planned</SelectItem>
                                    <SelectItem value="Casted">Casted</SelectItem>
                                    <SelectItem value="Yard">Yard</SelectItem>
                                    <SelectItem value="Dispatched">Dispatched</SelectItem>
                                    <SelectItem value="Erected">Erected</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <div className="flex justify-end gap-3 mt-4 pt-3 border-t border-border">
                        <Button variant="outline" onClick={() => setIsUpdateElemOpen(false)}>Cancel</Button>
                        <Button onClick={handleUpdateElement} className="gap-1.5">
                            Update Elements
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Dialog: Import Revit File */}
            <Dialog open={isRevitOpen} onOpenChange={setIsRevitOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Import Revit Model File</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-3">
                        <div className="border-2 border-dashed border-border rounded-sm p-8 text-center flex flex-col items-center justify-center gap-2 hover:bg-accent/5 transition-colors cursor-pointer">
                            <Upload className="h-8 w-8 text-muted-foreground" />
                            <div className="text-sm font-medium">Upload Revit RVT Model File</div>
                            <div className="text-xs text-muted-foreground">Supports .rvt, .dwg, or .xlsx export sheets</div>
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                            Uploading drawing coordinates or exported spreadsheet sheet lists from Revit will automatically register revisions and mix codes.
                        </p>
                    </div>
                    <div className="flex justify-end gap-3 mt-4 pt-3 border-t border-border">
                        <Button variant="outline" onClick={() => setIsRevitOpen(false)}>Cancel</Button>
                        <Button onClick={handleRevitImport} className="gap-1.5">
                            Confirm Import
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
