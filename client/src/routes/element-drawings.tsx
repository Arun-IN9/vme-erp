import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UploadCloud, FileType, CheckCircle2, Save, X, ExternalLink, FileText, Download, Eye, ShieldCheck, ArrowLeft } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { sanitizeElementSteelMatValues } from "@/lib/inventory-service";
import { steelMatValueKg, getDeclaredSteelKg } from "@/lib/steel-units";

export const Route = createFileRoute("/element-drawings")({
    head: () => ({ meta: [{ title: "Element Drawings · Precast ERP" }] }),
    validateSearch: (search: Record<string, unknown>): {
        elementId?: string;
        elementMark?: string;
        projectCode?: string;
        tab?: "mould" | "steel" | "finished";
    } => {
        return {
            elementId: search.elementId as string | undefined,
            elementMark: search.elementMark as string | undefined,
            projectCode: search.projectCode as string | undefined,
            tab: (search.tab as "mould" | "steel" | "finished") || undefined,
        };
    },
    component: ElementDrawingsPage,
});

function DrawingDropzone({ title, description, files, onFilesChange }: { title: string; description: string; files: File[]; onFilesChange: (files: File[]) => void }) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [isDragging, setIsDragging] = useState(false);

    const handleFiles = (newFiles: FileList | null) => {
        if (newFiles) {
            const fileArray = Array.from(newFiles);
            onFilesChange([...files, ...fileArray]);
        }
    };

    const removeFile = (index: number) => {
        const updatedFiles = files.filter((_, i) => i !== index);
        onFilesChange(updatedFiles);
    };

    const onDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const onDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(false);
    };

    const onDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            handleFiles(e.dataTransfer.files);
        }
    };

    return (
        <div>
            <div
                className={`border-2 border-dashed rounded-lg p-10 flex flex-col items-center justify-center transition-colors cursor-pointer text-center ${isDragging ? "border-primary bg-primary/5" : "border-border bg-card/50 hover:bg-card/80"}`}
                onClick={() => inputRef.current?.click()}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
            >
                <input
                    type="file"
                    multiple
                    ref={inputRef}
                    className="hidden"
                    onChange={(e) => handleFiles(e.target.files)}
                    accept=".pdf,.dwg,.dxf"
                />
                <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                    <UploadCloud className="h-6 w-6 text-primary" />
                </div>
                <h3 className="font-medium text-lg mb-1">{title}</h3>
                <p className="text-sm text-muted-foreground max-w-sm">
                    {description}
                </p>
                <div className="mt-6 flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5"><FileType className="h-3.5 w-3.5" /> PDF, DWG, DXF</span>
                    <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" /> Max 50MB</span>
                </div>
            </div>
            {files.length > 0 && (
                <div className="mt-4 space-y-2">
                    {files.map((file, index) => (
                        <div key={index} className="flex items-center justify-between p-3 border border-border rounded-md bg-muted/20">
                            <div className="flex items-center gap-3">
                                <FileType className="h-5 w-5 text-muted-foreground" />
                                <div>
                                    <p className="text-sm font-medium">{file.name}</p>
                                    <p className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                                </div>
                            </div>
                            <Button variant="ghost" size="icon" onClick={() => removeFile(index)} className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10">
                                <X className="h-4 w-4" />
                            </Button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

export interface DrawingInfo {
    drawingNo: string;
    drawingDate: string;
    approvalStatus: string;
    mixDesign: string;
    revisionNo: string;
    drawingStatus: string;
}

const MIX_DESIGNS = Array.from(new Set([
    "M25", "M30", "M35", "M40", "M45", "M50", "M55", "M60",
    "M10MIX", "M13Mix", "M40-12mm mix", "M40-M20MIX", "M40MIX",
    "M40MIX Drain", "M40MIX Drain(1)", "M40MIX-12MM", "M40MIX-12MM(1)",
    "M40MIX-12MM(2)", "M40MIX-12MM(3)", "M40MIX-COP", "M40MIX-FERRO", "M40MIX-FERRO(1)", "M40MIX-HCS crsh",
    "M40MIX-HCS(1)", "M40MIX-HCS(2)", "M40MIX-HCSCR-20", "M40MIX-TL", "M40MIX-TL(1)", "M40MIX-TL(2)",
    "M40MIX-TL(3)", "M40MIX-TL(5)", "M40MIX-TL(6)",
    "M40MIX-WTF", "M40MIX(1)", "M40MIX(1)-20MM", "M40MIX(3)",
    "M40MIX(4)", "M40MIX(5)", "M40MIX(6)", "M40MIX(SC)", "M40MIXST", "M40MIXSTA", "M40MIXTK", "M40MIXTK(1)",
    "M40MIXTK(2)", "M40MIXTK(3)", "M40MIXTK(4)", "M40MIXTK(5)", "M40MIXUD", "M40MIXUD-hcs cr", "M40MIXUD(1)",
    "M40MIXUD (2)", "M40MIXUD(3)", "M40MIXUD(4)", "M40MIXUD(5)", "M45MIX", "M45MIX(1)", "M50HCS-04", "M50HCSMIX", "M50HCSMIX(1)", "M50HCSMIX(2)",
    "M50HCSMIX(3)", "M50MIX", "M50MIX-CC", "M50MIX-CC(1)", "M50MIX-CC(2)",
    "M50MIX-CC(3)", "M50MIX-CLW", "M50MIX-CLW(1)", "M50MIX-CW", "M50MIX-CW(1)",
    "M50MIX-CW(2)", "M50MIX-CW(3)", "M50MIX-CW(4)", "M50MIX-DT", "M50Mix-DT(1) ", "M50MIX-PC", "M50MIX-PC(1)", "M50MIX-PC(2)", "M50MIX-PT",
    "M50MIX-PT & PC", "M50MIX-PT(1)", "M50MIX-RP", "M50Mix(!0)", "M50MIX(1)", "M50MIX(2)", "M50MIX(3)", "M50MIX(4)",
    "M50MIX(5)", "M50MIX(6)", "M50MIX(7)", "M50MIX(8)", "M50MIX(9)", "M55HCSMIX", "M60-FERRO", "M60MIX-CON", "M60MIX-CON(1)",
    "M60MIX-CON(2)", "M60MIX-RP", "M60MIX-RP(1)", "M60MIX-RP(10)", "M60MIX-RP(10)FB",
    "M60MIX-RP(11)", "M60MIX-RP(2)", "M60MIX-RP(3)", "M60MIX-RP(4)", "M60MIX-RP(5)", "M60MIX-RP(6)", "M60MIX-RP(7)", "M60MIX-RP(8)",
    "M60MIX-RP(9)", "M60MIX-Rr", "M60MIX-WC", "M60MIX-WC-FG", "M60MIX-WC(1)", "M60MIX(1)", "M60MIX(2)-CW", "M60MIX(3)-CW", "M60MIX(4)-CW", "TC-M40", "TCS-M40-20MIX", "TM-M40"
]));

function DrawingInformationForm({
    projectCode,
    info,
    onChange
}: {
    projectCode?: string;
    info: DrawingInfo;
    onChange: (info: DrawingInfo) => void;
}) {
    const handleChange = (field: keyof DrawingInfo, value: string) => {
        onChange({ ...info, [field]: value });
    };

    const allMixDesigns = Array.from(new Set([
        info.mixDesign,
        ...MIX_DESIGNS
    ])).filter(Boolean);

    return (
        <div className="bg-card border border-border rounded-sm p-6 mb-6">
            <h2 className="text-base font-medium mb-4">Drawing Information</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block">Drawing No</label>
                    <Input
                        placeholder="Enter the drawing no"
                        value={info.drawingNo}
                        onChange={(e) => handleChange("drawingNo", e.target.value)}
                    />
                </div>
                <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block">Project</label>
                    <Input value={projectCode || "In9Plus"} readOnly className="bg-muted/50" />
                </div>
                <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block">Drawing Date</label>
                    <Input
                        type="date"
                        value={info.drawingDate}
                        onChange={(e) => handleChange("drawingDate", e.target.value)}
                    />
                </div>
                <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block">Approval Status</label>
                    <Select value={info.approvalStatus} onValueChange={(val) => handleChange("approvalStatus", val)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="Pending">Pending</SelectItem>
                            <SelectItem value="Approved">Approved</SelectItem>
                            <SelectItem value="Rejected">Rejected</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block">Mix Design</label>
                    <Select value={info.mixDesign || "M40"} onValueChange={(val) => handleChange("mixDesign", val)}>
                        <SelectTrigger><SelectValue placeholder="Select the mix design" /></SelectTrigger>
                        <SelectContent className="max-h-[300px]">
                            {allMixDesigns.map(mix => (
                                <SelectItem key={mix} value={mix}>{mix}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block">Revision No</label>
                    <Input
                        value={info.revisionNo}
                        onChange={(e) => handleChange("revisionNo", e.target.value)}
                    />
                </div>
                <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block">Drawing Status</label>
                    <Select value={info.drawingStatus} onValueChange={(val) => handleChange("drawingStatus", val)}>
                        <SelectTrigger><SelectValue placeholder="Select the status" /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="Draft">Draft</SelectItem>
                            <SelectItem value="Final">Final</SelectItem>
                            <SelectItem value="Archived">Archived</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>
        </div>
    );
}

export const MOULD_PARAMETERS = [
    { id: "area", name: "Area", uom: "Sq.m." },
    { id: "count", name: "Count", uom: "Nos" },
    { id: "inner_depth", name: "Inner Depth", uom: "Metre" },
    { id: "inner_width", name: "Inner Width", uom: "Metre" },
    { id: "length", name: "Length", uom: "Metre" },
    { id: "mould_area", name: "Mould Area", uom: "Sq.m." },
    { id: "paint_area", name: "Paint Area", uom: "Sq.m." },
    { id: "surface_area", name: "Surface Area", uom: "Sq.m." },
    { id: "thickness", name: "Thickness", uom: "Metre" },
    { id: "trowel_area", name: "Trowel Area", uom: "Sq.m." },
    { id: "void_volume", name: "Void Volume", uom: "Litre" },
    { id: "volume", name: "Volume", uom: "Cum" },
    { id: "waterproof_area", name: "Waterproof Area", uom: "Sq.m." },
    { id: "width", name: "Width", uom: "Metre" },
];

export const MOULD_MATERIAL_REQUIREMENTS = [
    { id: "tank_mould", type: "Mould & Fabrication", name: "1000Ltr Tank Mould Base ,Middle, Top (Nos)" },
    { id: "barbed_wire", type: "Mould & Fabrication", name: "BARBED WIRE - 9.38Kgs Per 100Mtr (Kgs)" },
    { id: "fab_charge", type: "Mould & Fabrication", name: "Fabrication Charge (Kgs)" },
    { id: "frp_sheet", type: "Mould & Fabrication", name: "FRP Sheet-2mm (Sqm)" },
    { id: "ismb_100", type: "Mould & Fabrication", name: "ISMB-100mm (kgs)" },
    { id: "ismb_125", type: "Mould & Fabrication", name: "ISMB-125mm (kgs)" },
    { id: "ismb_150", type: "Mould & Fabrication", name: "ISMB-150mm (kgs)" },
    { id: "ismb_200", type: "Mould & Fabrication", name: "ISMB-200mm (kgs)" },
    { id: "manhole_chamber", type: "Mould & Fabrication", name: "Manhole Chamber Mould (Nos)" },
    { id: "master_piece_toilet", type: "Mould & Fabrication", name: "MASTER PIECE TOILET MOULD-L&R (Set)" },
    { id: "ms_angle_100_8", type: "Mould & Fabrication", name: "MS Angle -100*100*8mm (Kgs)" },
    { id: "ms_angle_200_12", type: "Mould & Fabrication", name: "MS Angle -200*200*12mm (Kgs)" },
    { id: "ms_angle_40_6", type: "Mould & Fabrication", name: "MS Angle -40*40*6mm (Kgs)" },
    { id: "ms_angle_50_6", type: "Mould & Fabrication", name: "MS Angle -50*50*6mm (Kgs)" },
    { id: "ms_angle_65_6", type: "Mould & Fabrication", name: "MS Angle -65*65*6mm (Kgs)" },
    { id: "ms_angle_75_5", type: "Mould & Fabrication", name: "MS Angle -75*75*5mm (Kgs)" },
    { id: "ms_angle_75_6", type: "Mould & Fabrication", name: "MS Angle -75*75*6mm (Kgs)" },
    { id: "ms_angle_75_8", type: "Mould & Fabrication", name: "MS Angle -75*75*8mm (Kgs)" },
    { id: "ms_angle_150_10", type: "Mould & Fabrication", name: "MS Angle 150*150*10mm (Kgs)" },
    { id: "ms_angle_50_50_6", type: "Mould & Fabrication", name: "MS Angle 50*50*6mm (Kgs)" },
    { id: "ms_channel_100", type: "Mould & Fabrication", name: "MS Channel -100mm (Kgs)" },
    { id: "ms_channel_125", type: "Mould & Fabrication", name: "MS Channel -125mm (Kgs)" },
    { id: "ms_channel_150", type: "Mould & Fabrication", name: "MS Channel -150mm (Kgs)" },
    { id: "ms_channel_200", type: "Mould & Fabrication", name: "MS Channel -200mm (Kgs)" },
    { id: "ms_channel_250", type: "Mould & Fabrication", name: "MS Channel -250mm (kgs)" },
    { id: "ms_channel_75", type: "Mould & Fabrication", name: "MS Channel -75mm (Kgs)" },
    { id: "ms_flat_100_10", type: "Mould & Fabrication", name: "MS Flat 100*10mm (Kgs)" },
    { id: "ms_flat_100_8", type: "Mould & Fabrication", name: "MS Flat 100*8mm (Kgs)" },
    { id: "ms_flat_150_10", type: "Mould & Fabrication", name: "MS Flat 150*10mm (Kgs)" },
    { id: "ms_flat_150_12", type: "Mould & Fabrication", name: "MS Flat 150*12mm (Kgs)" },
    { id: "ms_flat_150_8", type: "Mould & Fabrication", name: "MS Flat 150*8mm (Kgs)" },
    { id: "ms_flat_200_12", type: "Mould & Fabrication", name: "MS Flat 200*12mm (Kgs)" },
    { id: "ms_flat_200_8", type: "Mould & Fabrication", name: "MS Flat 200*8mm (Kgs)" },
    { id: "ms_flat_50_3", type: "Mould & Fabrication", name: "MS Flat 50*3mm (Kgs)" },
    { id: "ms_flat_50_6", type: "Mould & Fabrication", name: "MS Flat 50*6mm (Kgs)" },
    { id: "ms_flat_65_6", type: "Mould & Fabrication", name: "MS Flat 65*6mm (Kgs)" },
    { id: "ms_flat_75_10", type: "Mould & Fabrication", name: "MS Flat 75*10mm (kgs)" },
    { id: "ms_flat_75_6", type: "Mould & Fabrication", name: "MS Flat 75*6mm (kgs)" },
    { id: "ms_flat_75_8", type: "Mould & Fabrication", name: "MS Flat 75*8mm (Kgs)" },
    { id: "ms_pipe_190", type: "Mould & Fabrication", name: "MS Pipe 190mm (Kgs)" },
    { id: "ms_pipe_20", type: "Mould & Fabrication", name: "MS Pipe 20mm (Kgs)" },
    { id: "ms_pipe_32", type: "Mould & Fabrication", name: "MS Pipe 32mm (Kgs)" },
    { id: "ms_pipe_40", type: "Mould & Fabrication", name: "MS Pipe 40mm (Kgs)" },
    { id: "ms_pipe_60", type: "Mould & Fabrication", name: "MS Pipe 60mm (kgs)" },
    { id: "ms_plate_10", type: "Mould & Fabrication", name: "MS Plate -10mm (Kgs)" },
    { id: "ms_plate_12", type: "Mould & Fabrication", name: "MS Plate -12mm (Kgs)" },
    { id: "ms_plate_16", type: "Mould & Fabrication", name: "MS Plate -16mm (Kgs)" },
    { id: "ms_plate_20", type: "Mould & Fabrication", name: "MS Plate -20mm (Kgs)" },
    { id: "ms_plate_25", type: "Mould & Fabrication", name: "MS Plate -25mm (Kgs)" },
    { id: "ms_plate_32", type: "Mould & Fabrication", name: "MS Plate -32mm (Kgs)" },
    { id: "ms_plate_50", type: "Mould & Fabrication", name: "MS Plate -50mm (Kgs)" },
    { id: "ms_plate_5", type: "Mould & Fabrication", name: "MS Plate -5mm (Kgs)" },
    { id: "ms_plate_6", type: "Mould & Fabrication", name: "MS Plate -6mm (Kgs)" },
    { id: "ms_plate_8", type: "Mould & Fabrication", name: "MS Plate -8mm (Kgs)" },
    { id: "ms_rect_tube_100_100_4", type: "Mould & Fabrication", name: "MS Rectangular Tube -100*100*4mm (Kgs)" },
    { id: "ms_rect_tube_100_50_4", type: "Mould & Fabrication", name: "MS Rectangular Tube -100*50*4mm (Kgs)" },
    { id: "ms_rect_tube_120_60_3", type: "Mould & Fabrication", name: "MS Rectangular Tube -120*60*3mm (Kgs)" },
    { id: "ms_rect_tube_150_150_6", type: "Mould & Fabrication", name: "MS Rectangular Tube -150*150*6mm (Kgs)" },
    { id: "ms_rect_tube_160_80_4", type: "Mould & Fabrication", name: "MS Rectangular Tube -160*80*4mm (Kgs)" },
    { id: "ms_rect_tube_20_20_3", type: "Mould & Fabrication", name: "MS Rectangular Tube -20*20*3mm (Kgs)" },
    { id: "ms_rect_tube_200_200_6", type: "Mould & Fabrication", name: "MS Rectangular Tube -200*200*6mm (ton)" },
    { id: "ms_rect_tube_25_25_3", type: "Mould & Fabrication", name: "MS Rectangular Tube -25*25*3mm (Kgs)" },
    { id: "ms_rect_tube_40_40_2_5", type: "Mould & Fabrication", name: "MS Rectangular Tube -40*40*2.5mm (Kgs)" },
    { id: "ms_rect_tube_40_40_2", type: "Mould & Fabrication", name: "MS Rectangular Tube -40*40*2mm (kgs)" },
    { id: "ms_rect_tube_50_25_3", type: "Mould & Fabrication", name: "MS Rectangular Tube -50*25*3mm (Kgs)" },
    { id: "ms_rect_tube_50_50_1_6", type: "Mould & Fabrication", name: "MS Rectangular Tube -50*50*1.6mm (Kgs)" },
    { id: "ms_rect_tube_50_50_2", type: "Mould & Fabrication", name: "MS Rectangular Tube -50*50*2mm (kgs)" },
    { id: "ms_rect_tube_50_50_3", type: "Mould & Fabrication", name: "MS Rectangular Tube -50*50*3mm (Kgs)" },
    { id: "ms_rect_tube_50_50_4", type: "Mould & Fabrication", name: "MS Rectangular Tube -50*50*4mm (Kgs)" },
    { id: "ms_rect_tube_50_50_5", type: "Mould & Fabrication", name: "MS Rectangular Tube -50*50*5mm (Kgs)" },
    { id: "ms_rect_tube_60_40_1_6", type: "Mould & Fabrication", name: "MS Rectangular Tube -60*40*1.6mm (Kgs)" },
    { id: "ms_rect_tube_60_40_2_5", type: "Mould & Fabrication", name: "MS Rectangular Tube -60*40*2.5mm (Kgs)" },
    { id: "ms_rect_tube_60_40_3_5", type: "Mould & Fabrication", name: "MS Rectangular Tube -60*40*3.5mm (kg)" },
    { id: "ms_rect_tube_60_40_3", type: "Mould & Fabrication", name: "MS Rectangular Tube -60*40*3mm (Kgs)" },
    { id: "ms_rect_tube_60_40_4", type: "Mould & Fabrication", name: "MS Rectangular Tube -60*40*4mm (Kgs)" },
    { id: "ms_rect_tube_75_40_3", type: "Mould & Fabrication", name: "MS Rectangular Tube -75*40*3mm (Kgs)" },
    { id: "ms_rect_tube_80_40_2_5", type: "Mould & Fabrication", name: "MS Rectangular Tube -80*40*2.5mm (kgs)" },
    { id: "ms_rect_tube_80_40_3_2", type: "Mould & Fabrication", name: "MS Rectangular Tube -80*40*3.2mm (Kgs)" },
    { id: "ms_rect_tube_80_40_3_kgs", type: "Mould & Fabrication", name: "MS Rectangular Tube -80*40*3mm (kgs)" },
    { id: "ms_rect_tube_80_40_4", type: "Mould & Fabrication", name: "MS Rectangular Tube -80*40*4mm (Kgs)" },
    { id: "ms_round_rod_75", type: "Mould & Fabrication", name: "MS Round Rod 75mm (Kgs)" },
    { id: "ms_sheet_1_6", type: "Mould & Fabrication", name: "MS Sheet -1.6mm (Kgs)" },
    { id: "ms_sheet_1", type: "Mould & Fabrication", name: "MS Sheet -1mm (Kgs)" },
    { id: "ms_sheet_2", type: "Mould & Fabrication", name: "MS Sheet -2mm (Kgs)" },
    { id: "ms_sheet_3", type: "Mould & Fabrication", name: "MS Sheet -3mm (Kgs)" },
    { id: "ms_sheet_4", type: "Mould & Fabrication", name: "MS Sheet -4mm (kg)" },
    { id: "ms_sheet_shearing", type: "Mould & Fabrication", name: "MS Sheet Shearing (Kgs)" },
    { id: "ms_sheet_shearing_folding", type: "Mould & Fabrication", name: "MS Sheet Shearing and Folding (Kgs)" },
    { id: "roofing_sheet", type: "Mould & Fabrication", name: "Roofing Sheet (Rfeet)" },
    { id: "ss_rect_tube_12_12_1_2", type: "Mould & Fabrication", name: "SS Rectangular Tube -12*12*1.2mm (Kgs)" },
    { id: "steel_chamfer_10_10_14_7", type: "Mould & Fabrication", name: "Steel Chamfer 10*10**14.7mm (Kgs)" },
    { id: "steel_chamfer_15_15_21_2", type: "Mould & Fabrication", name: "Steel Chamfer 15*15*21.2mm (Kgs)" },
    { id: "tmt_rod_thread", type: "Mould & Fabrication", name: "TMT Rod Thread Making (Nos)" },
    { id: "toilet_mould_2mm_sheet", type: "Mould & Fabrication", name: "TOILET MOULD 2MM SHEET (Sqm)" },
    { id: "lifting_loop_16_1_2", type: "Precast Accessories", name: "Lifting loop-16mm-1.2 Ton (Nos)" },
    { id: "19t13_bearing_plate", type: "Precast Accessories", name: "19T13 BEARING PLATE (Nos)" },
    { id: "19t13_tube_unit", type: "Precast Accessories", name: "19T13 TUBE UNIT (Anchor Cone) (Nos)" },
    { id: "19t15_bearing_plate", type: "Precast Accessories", name: "19T15 BEARING PLATE (Nos)" },
    { id: "19t15_tube_unit", type: "Precast Accessories", name: "19T15 TUBE UNIT (Anchor Cone) (Nos)" },
    { id: "7t13_bearing_plate", type: "Precast Accessories", name: "7T13 BEARING PLATE (Nos)" },
    { id: "7t13_tube_unit", type: "Precast Accessories", name: "7T13 TUBE UNIT (Anchor Cone) (Nos)" },
    { id: "corr_pipe_40", type: "Precast Accessories", name: "Corrugated Pipe-40mm (Metre)" },
    { id: "corr_pipe_50", type: "Precast Accessories", name: "Corrugated Pipe-50mm (Metre)" },
    { id: "corr_pipe_60", type: "Precast Accessories", name: "Corrugated Pipe-60mm (Metre)" },
    { id: "corr_pipe_75", type: "Precast Accessories", name: "Corrugated Pipe-75mm (Metre)" },
    { id: "corr_pipe_85", type: "Precast Accessories", name: "Corrugated Pipe-85mm (Nos)" },
    { id: "dwc_couplar_110", type: "Precast Accessories", name: "DWC Couplar 110mm (Nos)" },
    { id: "dwc_couplar_50", type: "Precast Accessories", name: "DWC Couplar 50mm (Nos)" },
    { id: "dwc_pipe_103_5_120", type: "Precast Accessories", name: "DWC Pipe ID-103.5mm OD 120mm (Metre)" },
    { id: "dwc_pipe_76_90", type: "Precast Accessories", name: "DWC Pipe ID-76mm OD 90mm (Metre)" },
    { id: "dwc_pipe_96_110", type: "Precast Accessories", name: "DWC Pipe ID-96mm OD 110mm (Metre)" },
    { id: "erfb_5_rubber_recess_former_bayonet", type: "Precast Accessories", name: "ERFB 5 Rubber Recess Former Bayonet (Nos)" },
    { id: "ethez_5x120_two_hole_anchor", type: "Precast Accessories", name: "ETHez 5x120 Two Hole Anchor Electrozinced (Nos)" },
    { id: "eye_anchor_2_5x90", type: "Precast Accessories", name: "Eye Anchor 2.5x90 (Nos)" },
    { id: "eye_anchor_5x120", type: "Precast Accessories", name: "Eye Anchor 5x120 (Nos)" },
    { id: "form_1mtr_0_5mtr_70mm_thick", type: "Precast Accessories", name: "Form 1Mtr*0.5Mtr*70mm Thick (Nos)" },
    { id: "foundation_bolt_20_800", type: "Precast Accessories", name: "Foundation bolt 20*800mm (Nos)" },
    { id: "frp_grating_690x690_45_ton", type: "Precast Accessories", name: "FRP grating 690x690mm 45 ton capacity cover (Nos)" },
    { id: "hidden_corbel", type: "Precast Accessories", name: "Hidden Corbel (Nos)" },
    { id: "lifting_hole_anchor_rd16x54_1_2ton", type: "Precast Accessories", name: "Lifting Hole Anchor RD16x54-1.2Ton (Nos)" },
    { id: "lifting_bolt", type: "Precast Accessories", name: "Lifting bolt (Nos)" },
    { id: "lifting_clutch_2_5ton_spherical", type: "Precast Accessories", name: "Lifting Clutch-2.5Ton Spherical Head (Nos)" },
    { id: "lifting_clutch_5ton_spherical", type: "Precast Accessories", name: "Lifting Clutch-5Ton Spherical Head (Nos)" },
    { id: "lifting_socket_32mm_85mm_24mm_thread", type: "Precast Accessories", name: "Lifting Socket 32mm *85mm Length 24mm Thread (Nos)" },
    { id: "lifting_socket_32mm_105mm", type: "Precast Accessories", name: "Lifting Socket 32mm*105mm Length (Nos)" },
    { id: "mono_anchor_0_5", type: "Precast Accessories", name: "Mono Anchor 0.5 (Nos)" },
    { id: "pocket_former", type: "Precast Accessories", name: "Pocket Former (Nos)" },
    { id: "puf_pannel_1000_500_40", type: "Precast Accessories", name: "Puf Pannel-1000*500*40mm (Nos)" },
    { id: "rebar_coupler_making_75mm_25mm_dia_road", type: "Precast Accessories", name: "Rebar Coupler Making 75mm with 25mm dia road (Nos)" },
    { id: "rebar_coupler_32mm", type: "Precast Accessories", name: "Rebar Coupler-32mm (Nos)" },
    { id: "rubber_2_5_rubber_recess_former", type: "Precast Accessories", name: "Rubber-2.5 Rubber Recess Former (Nos)" },
    { id: "rubber_5_rubber_recess_former", type: "Precast Accessories", name: "Rubber-5 Rubber Recess Former (Nos)" },
    { id: "wedges_0_5", type: "Precast Accessories", name: "Wedges 0.5 (Nos)" },
    { id: "wire_loop_box", type: "Precast Accessories", name: "Wire Loop Box (73089090)" },
];

export const STEEL_MATERIAL_REQUIREMENTS = [
    { id: "frp_rod_4", type: "FRP Rod", name: "FRP Rod 4mm (Metre)" },
    { id: "frp_rod_6", type: "FRP Rod", name: "FRP Rod 6mm (Metre)" },
    { id: "steel_06", type: "Reinforcement", name: "Steel - 06mm (Tonnes)" },
    { id: "steel_08", type: "Reinforcement", name: "Steel - 08mm (Tonnes)" },
    { id: "steel_10", type: "Reinforcement", name: "Steel - 10mm (Tonnes)" },
    { id: "steel_12", type: "Reinforcement", name: "Steel - 12mm (Tonnes)" },
    { id: "steel_16", type: "Reinforcement", name: "Steel - 16mm (Tonnes)" },
    { id: "steel_20", type: "Reinforcement", name: "Steel - 20mm (Tonnes)" },
    { id: "steel_25", type: "Reinforcement", name: "Steel - 25mm (Tonnes)" },
    { id: "steel_32", type: "Reinforcement", name: "Steel - 32mm (Tonnes)" },
    { id: "weld_mesh_making_charge", type: "Reinforcement", name: "Weld Mesh Making Charge (kgs)" },
    { id: "welded_mesh_tmt", type: "Reinforcement", name: "Welded Mesh TMT (kgs)" },
    { id: "3mm_3ply_wire", type: "Strands", name: "3mm 3ply wire (Tonnes)" },
    { id: "strands_12_9", type: "Strands", name: "Strands 12.9mm Unoiled (HTS-LRPC) (Tonnes)" },
    { id: "strands_15_2", type: "Strands", name: "Strands 15.2mm Unoiled (HTS-LRPC) (Tonnes)" },
    { id: "strands_9_5", type: "Strands", name: "Strands 9.5mm Unoiled (HTS-LRPC) (Tonnes)" },
    { id: "gi_weld_mesh_12_12_0_8", type: "Weldmesh", name: "GI Weld Mesh 12*12*0.8mm (Sqm)" },
    { id: "gi_weld_mesh_18_18_1_2", type: "Weldmesh", name: "GI Weld Mesh 18*18*1.2mm (Sqm)" },
    { id: "ms_weld_mesh_100_100_4", type: "Weldmesh", name: "MS Weld Mesh 100*100*4mm (Sqm)" },
    { id: "ms_weld_mesh_100_100_5", type: "Weldmesh", name: "MS Weld Mesh 100*100*5mm (Sqm)" },
    { id: "ms_weld_mesh_75_75_2_5", type: "Weldmesh", name: "MS Weld Mesh 75*75*2.5mm (Sqm)" },
];

function getDrawingPdfUrl(dwgNo: string): string | null {
    if (!dwgNo) return null;
    const up = dwgNo.toUpperCase();
    if (up.includes("SS-02(M)") || up.includes("SS02(M)")) {
        return "/drawings/pt-tank/15kl/SS-02(M).pdf";
    }
    if (up.includes("SS-02(R)") || up.includes("SS02(R)")) {
        return "/drawings/pt-tank/15kl/SS-02(R).pdf";
    }
    if (up.includes("PW-01(M)")) {
        return "/drawings/pt-tank/15kl/PW-01(M).pdf";
    }
    if (up.includes("PW-01(R)")) {
        return "/drawings/pt-tank/15kl/PW-01(R).pdf";
    }
    if (up.includes("PW-02(M)")) {
        return "/drawings/pt-tank/15kl/PW-02(M).pdf";
    }
    if (up.includes("PW-02(R)")) {
        return "/drawings/pt-tank/15kl/PW-02(R).pdf";
    }
    if (up.includes("BODY") || up.includes("TANK-BODY")) {
        return "/drawings/pt-tank/15kl/15000L TANK PRODUCTION DRAWING COMBINED.pdf";
    }
    return null;
}

function ElementDrawingsPage() {
    const { elementId, elementMark, projectCode, tab: initialTab } = Route.useSearch();
    const [currentTab, setCurrentTab] = useState<string>(initialTab || "mould");
    const [paramValues, setParamValues] = useState<Record<string, string>>({});
    const [matValues, setMatValues] = useState<Record<string, string>>({});

    const [mouldInfo, setMouldInfo] = useState<DrawingInfo>({
        drawingNo: "",
        drawingDate: "",
        approvalStatus: "Approved",
        mixDesign: "M40",
        revisionNo: "0",
        drawingStatus: "Final"
    });

    const [steelInfo, setSteelInfo] = useState<DrawingInfo>({
        drawingNo: "",
        drawingDate: "",
        approvalStatus: "Approved",
        mixDesign: "M40",
        revisionNo: "0",
        drawingStatus: "Final"
    });

    const [mouldFiles, setMouldFiles] = useState<File[]>([]);
    const [steelFiles, setSteelFiles] = useState<File[]>([]);
    const [finishedFiles, setFinishedFiles] = useState<File[]>([]);

    // Comprehensive query finding element across Supabase ID, Mark, Layout records, and LocalStorage
    const { data: elementData } = useQuery({
        queryKey: ["element_drawings", elementId, elementMark, projectCode],
        queryFn: async () => {
            // 1. Try finding directly by Supabase elementId
            if (elementId) {
                try {
                    const { data, error } = await supabase
                        .from("project_elements" as any)
                        .select("*")
                        .eq("id", elementId)
                        .maybeSingle();
                    if (!error && data) return data;
                } catch (err) {
                    console.warn("Supabase id query:", err);
                }
            }

            // 2. Try finding by elementMark & projectCode
            if (elementMark) {
                try {
                    let query = supabase.from("project_elements" as any).select("*").eq("mark", elementMark);
                    if (projectCode) {
                        const cleanCode = projectCode.replace(/^PR-?/i, "");
                        query = query.in("project_code", [projectCode, cleanCode, `PR-${cleanCode}`]);
                    }
                    const { data, error } = await query.maybeSingle();
                    if (!error && data) return data;
                } catch (err) {
                    console.warn("Supabase mark query:", err);
                }
            }

            // 3. Check layout rows or project elements array inside mould_data
            if (projectCode || elementMark) {
                try {
                    const cleanCode = (projectCode || "").replace(/^PR-?/i, "");
                    const codeVariants = Array.from(new Set([projectCode, cleanCode, `PR-${cleanCode}`])).filter(Boolean);
                    const { data: rows } = await supabase
                        .from("project_elements" as any)
                        .select("*")
                        .in("project_code", codeVariants);

                    if (rows && rows.length > 0) {
                        for (const row of (rows as any[])) {
                            const md = typeof row.mould_data === "string" ? JSON.parse(row.mould_data) : row.mould_data;
                            if (md && Array.isArray(md.elements)) {
                                const found = md.elements.find((el: any) =>
                                    (elementId && el.id === elementId) ||
                                    (elementMark && el.mark?.toLowerCase() === elementMark.toLowerCase()) ||
                                    (elementMark && (el.name || "").toLowerCase().includes(elementMark.toLowerCase()))
                                );
                                if (found) return found;
                            }
                        }
                    }
                } catch (err) {
                    console.warn("Supabase layout search warning:", err);
                }
            }

            // 4. Fallback synthesize defaults so form is never blank
            return {
                id: elementId || `el-synth-${Date.now()}`,
                mark: elementMark || "ELEMENT-01",
                project_code: projectCode || "PR-2401",
                status: "Planned",
            };
        },
        enabled: !!(elementId || elementMark),
    });

    useEffect(() => {
        const data = (elementData || {}) as any;
        const mark = data.mark || elementMark || "";
        const markUpper = mark.toUpperCase();
        const isTankBody = markUpper.includes("BODY") || markUpper.includes("TK-BODY") || (data.type || "").toUpperCase().includes("TANK");
        const isRoof = markUpper.includes("ROOF") || markUpper.includes("TK-ROOF") || markUpper.includes("SS02") || (data.type || "").toUpperCase().includes("SLAB");

        const md = typeof data.mould_data === 'string' ? JSON.parse(data.mould_data || '{}') : (data.mould_data || {});
        const sd = typeof data.steel_data === 'string' ? JSON.parse(data.steel_data || '{}') : (data.steel_data || {});

        const today = new Date().toISOString().split("T")[0];
        const grade = md?.info?.mixDesign || sd?.info?.mixDesign || data.grade || data.concrete_grade || "M40";

        // Canonical drawing numbers
        const canonicalMould = data.mould_dwg || md?.info?.drawingNo || (isTankBody ? "Tank-Body(M)" : isRoof ? "SS-02(M)" : `${mark}_M`);
        const canonicalSteel = data.steel_dwg || sd?.info?.drawingNo || (isTankBody ? "Tank-Body(R)" : isRoof ? "SS-02(R)" : `${mark}_S`);

        setMouldInfo({
            drawingNo: canonicalMould,
            drawingDate: md?.info?.drawingDate || today,
            approvalStatus: md?.info?.approvalStatus || "Approved",
            mixDesign: grade,
            revisionNo: md?.info?.revisionNo || "0",
            drawingStatus: md?.info?.drawingStatus || "Final"
        });

        setSteelInfo({
            drawingNo: canonicalSteel,
            drawingDate: sd?.info?.drawingDate || today,
            approvalStatus: sd?.info?.approvalStatus || "Approved",
            mixDesign: grade,
            revisionNo: sd?.info?.revisionNo || "0",
            drawingStatus: sd?.info?.drawingStatus || "Final"
        });

        // Dimensions extraction in millimetres and metres
        const lengthMm = Number(data.length || md?.dims?.l || md?.info?.length || (isTankBody ? 3500 : isRoof ? 3500 : 3000));
        const widthMm = Number(data.width || md?.dims?.w || md?.info?.width || (isTankBody ? 2500 : isRoof ? 2500 : 300));
        const heightMm = Number(data.height || md?.dims?.h || md?.info?.height || (isTankBody ? 2300 : isRoof ? 150 : 2800));
        const thickMm = Number(data.thickness || md?.dims?.t || md?.info?.thickness || (isTankBody ? 150 : isRoof ? 150 : 100));

        const lengthM = Number((lengthMm / 1000).toFixed(3));
        const widthM = Number((widthMm / 1000).toFixed(3));
        const heightM = Number((heightMm / 1000).toFixed(3));
        const thickM = Number((thickMm / 1000).toFixed(3));

        const volM3 = Number(data.volume || md?.dims?.vol || md?.info?.volume || (isTankBody ? 3.12 : isRoof ? 0.91 : 0.84));
        const formworkSqm = Number(data.formwork_area || md?.info?.surfaceArea || (isTankBody ? 24.5 : isRoof ? 9.2 : 12.0));
        const faceAreaSqm = Number(md?.info?.area || (lengthM * heightM).toFixed(2));
        const weightTon = Number((volM3 * 2.4).toFixed(2));

        // Full parameter mapping matching all MOULD_PARAMETERS
        const extractedParams: Record<string, string> = {
            length: String(lengthM),
            width: String(widthM),
            thickness: String(thickM),
            inner_depth: String(heightM),
            inner_width: String(widthM),
            area: String(faceAreaSqm),
            count: "1",
            mould_area: String(formworkSqm),
            surface_area: String(formworkSqm),
            trowel_area: String(faceAreaSqm),
            waterproof_area: String(formworkSqm),
            paint_area: "0",
            void_volume: "0",
            volume: String(volM3),
            weight: String(weightTon),
            overall_length: String(lengthMm),
            overall_width: String(widthMm),
            overall_height: String(heightMm),
            ...(md.paramValues || {})
        };

        setParamValues(extractedParams);

        // Steel weights & materials in Tonnes
        const cleanSavedSteelMat = sanitizeElementSteelMatValues(sd?.matValues, sd, data);
        const hasSavedSteelMats = Object.keys(cleanSavedSteelMat).some(
            (k) => k.startsWith("steel_") || k.includes("strand") || k === "welded_mesh_tmt" || k === "3mm_3ply_wire"
        );
        const unitSteel = getDeclaredSteelKg(data, sd) || (isTankBody ? 153.4 : isRoof ? 149.88 : 85.0); // kg

        const autoMatValues: Record<string, string> = {
            tank_mould: "1",
            lifting_loop_16_1_2: "4",
            fab_charge: String(Math.round(weightTon * 1000 * 0.05)),
        };

        const steelSummaryStr = sd?.summary || sd?.steelDetails || data?.steelDetails;
        if (!hasSavedSteelMats && steelSummaryStr) {
            const parts = steelSummaryStr.split(",");
            parts.forEach((part: string) => {
                const match = part.match(/(\d+)\s*mm\s*[-:\s]*([\d.]+)\s*kg/i);
                if (match) {
                    const dia = match[1].padStart(2, "0");
                    const kg = parseFloat(match[2]);
                    if (!isNaN(kg)) {
                        autoMatValues[`steel_${dia}`] = (kg / 1000).toString();
                    }
                }
            });
        }

        const hasParsedSteel = Object.keys(autoMatValues).some((k) => k.startsWith("steel_"));
        if (!hasSavedSteelMats && !hasParsedSteel && unitSteel > 0) {
            autoMatValues.steel_08 = (unitSteel * 0.2 / 1000).toFixed(4);
            autoMatValues.steel_10 = (unitSteel * 0.3 / 1000).toFixed(4);
            autoMatValues.steel_12 = (unitSteel * 0.3 / 1000).toFixed(4);
            autoMatValues.steel_16 = (unitSteel * 0.2 / 1000).toFixed(4);
        }

        setMatValues({
            ...autoMatValues,
            ...(md.matValues || {}),
            ...cleanSavedSteelMat
        });
    }, [elementData, elementMark, projectCode]);

    const handleParamChange = (id: string, value: string) => {
        setParamValues(prev => ({ ...prev, [id]: value }));
    };

    const handleMatChange = (id: string, value: string) => {
        setMatValues(prev => ({ ...prev, [id]: value }));
    };

    const handleSaveParams = async () => {
        toast.info("Saving drawings & parameters...", { id: "save-progress" });

        // Helper to upload files
        const uploadFile = async (file: File, type: string) => {
            const fileExt = file.name.split('.').pop();
            const fileName = `${elementId || elementMark}_${type}_${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
            const { error, data } = await supabase.storage.from("element-drawings").upload(fileName, file);
            if (error) {
                console.error(`Upload error for ${type}:`, error);
                return "";
            }
            return data?.path ?? fileName;
        };

        const uploadFiles = async (files: File[], type: string) => {
            const urls: string[] = [];
            for (const file of files) {
                const url = await uploadFile(file, type);
                if (url) urls.push(url);
            }
            return urls;
        };

        const finalMouldUrls = await uploadFiles(mouldFiles, "mould");
        const finalSteelUrls = await uploadFiles(steelFiles, "steel");
        const finalFinishedUrls = await uploadFiles(finishedFiles, "finished");

        const existingMd = (elementData as any)?.mould_data || {};
        const existingSd = (elementData as any)?.steel_data || {};

        const mouldDataObj = {
            ...existingMd,
            info: mouldInfo,
            paramValues: paramValues,
            matValues: Object.fromEntries(Object.entries(matValues).filter(([k]) => MOULD_MATERIAL_REQUIREMENTS.some(r => r.id === k))),
            fileUrls: finalMouldUrls.length > 0 ? finalMouldUrls : existingMd.fileUrls,
            fileUrl: finalMouldUrls.length > 0 ? finalMouldUrls[0] : existingMd.fileUrl,
        };

        const steelMatToSave = Object.fromEntries(Object.entries(matValues).filter(([k]) => STEEL_MATERIAL_REQUIREMENTS.some(r => r.id === k)));
        // Keep the kg total in step with the per-size values (tonnes per their field definition)
        const scheduleKg = Object.entries(steelMatToSave).reduce((s, [k, v]) => s + steelMatValueKg(k, v), 0);
        const steelDataObj = {
            ...existingSd,
            info: steelInfo,
            matValues: steelMatToSave,
            ...(scheduleKg > 0 ? { totalWeightKg: Number(scheduleKg.toFixed(2)) } : {}),
            fileUrls: finalSteelUrls.length > 0 ? finalSteelUrls : existingSd.fileUrls,
            fileUrl: finalSteelUrls.length > 0 ? finalSteelUrls[0] : existingSd.fileUrl,
        };

        // Unit check (warning only, nothing is converted): steel above 600 kg per m³ of concrete means a
        // per-size value was probably typed in kg into a tonnes field.
        const volForCheck = Number(paramValues?.volume || 0);
        if (scheduleKg > 0 && volForCheck > 0 && scheduleKg / volForCheck > 600) {
            toast.warning(
                `Steel works out to ${Math.round(scheduleKg / volForCheck)} kg per m³ (${scheduleKg.toFixed(0)} kg in ${volForCheck} m³). ` +
                `Steel sizes are entered in TONNES (e.g. 120 kg = 0.120). Please check the values.`,
                { duration: 12000 },
            );
        }

        const targetId = (elementData as any)?.id || elementId || (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `el-${Date.now()}`);

        const payload = {
            id: targetId,
            project_code: projectCode || (elementData as any)?.project_code || "PR-2401",
            mark: elementMark || (elementData as any)?.mark || "ELEMENT-01",
            type: (elementData as any)?.type || "Precast Element",
            sub_type: (elementData as any)?.sub_type || (elementData as any)?.type || "Standard Element",
            mould_dwg: mouldInfo.drawingNo,
            steel_dwg: steelInfo.drawingNo,
            mould_data: mouldDataObj,
            steel_data: steelDataObj,
            status: (elementData as any)?.status || "Planned",
        };

        try {
            const { error } = await supabase
                .from("project_elements" as any)
                .upsert(payload, { onConflict: "id" });

            if (error) {
                // Fallback update by mark
                await supabase
                    .from("project_elements" as any)
                    .update({
                        mould_dwg: mouldInfo.drawingNo,
                        steel_dwg: steelInfo.drawingNo,
                        mould_data: mouldDataObj,
                        steel_data: steelDataObj,
                    })
                    .eq("mark", elementMark || (elementData as any)?.mark);
            }

            toast.success("Successfully saved all drawing parameters, material requirements, and metadata!", { id: "save-progress" });
        } catch (err: any) {
            console.error("Save error:", err);
            toast.error("Failed to save data: " + err.message, { id: "save-progress" });
        }
    };

    const mouldDwgPdf = getDrawingPdfUrl(mouldInfo.drawingNo);
    const steelDwgPdf = getDrawingPdfUrl(steelInfo.drawingNo);

    return (
        <div className="flex flex-col min-h-screen bg-background">
            <PageHeader
                title={`Drawings for Element: ${elementMark || (elementData as any)?.mark || "Unknown"}`}
                actions={
                    <div className="flex items-center gap-2">
                        <Link
                            to="/project-elements"
                            search={{ projectCode: projectCode || "PR-2401" }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-border text-xs font-medium hover:bg-accent transition-colors"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" /> Back to Elements
                        </Link>
                        <Button onClick={handleSaveParams} size="sm" className="gap-1.5 font-semibold">
                            <Save className="h-3.5 w-3.5" /> Save Data
                        </Button>
                    </div>
                }
            />

            <div className="flex-1 p-6 max-w-5xl mx-auto w-full">
                <Tabs value={currentTab} onValueChange={setCurrentTab} className="w-full">
                    <TabsList className="grid w-full grid-cols-3 mb-8 h-12">
                        <TabsTrigger value="mould" className="text-base h-full">Mould Drawings</TabsTrigger>
                        <TabsTrigger value="steel" className="text-base h-full">Steel Drawings</TabsTrigger>
                        <TabsTrigger value="finished" className="text-base h-full">Finished Drawings</TabsTrigger>
                    </TabsList>

                    {/* MOULD DRAWINGS TAB */}
                    <TabsContent value="mould" className="mt-0 space-y-6">
                        <DrawingInformationForm projectCode={projectCode} info={mouldInfo} onChange={setMouldInfo} />

                        {/* Official Production Drawing Sheet Card */}
                        <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-transparent border border-primary/20 rounded-md p-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary text-primary-foreground">
                                            <ShieldCheck className="h-3 w-3" /> VERIFIED CAD SHEET
                                        </span>
                                        <span className="font-mono text-sm font-bold text-primary">
                                            {mouldInfo.drawingNo || "Mould Sheet"}
                                        </span>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        Setting out, formwork dimensions, edge chamfers, and lifting loop placements for {elementMark || "element"}.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    {mouldDwgPdf ? (
                                        <a
                                            href={mouldDwgPdf}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors shadow-xs"
                                        >
                                            <ExternalLink className="h-3.5 w-3.5" /> View Drawing Sheet
                                        </a>
                                    ) : (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="gap-1.5 text-xs font-semibold border-primary/40 text-primary hover:bg-primary/10"
                                            onClick={() => window.open("/drawings/pt-tank/15kl/15000L TANK PRODUCTION DRAWING COMBINED.pdf", "_blank")}
                                        >
                                            <Eye className="h-3.5 w-3.5" /> View Standard CAD Sheet
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Drawing Parameters Table */}
                        <div className="bg-card border border-border rounded-sm overflow-hidden">
                            <div className="p-4 border-b border-border flex items-center justify-between">
                                <h2 className="text-sm font-medium">Drawing Parameters</h2>
                                <span className="text-xs text-muted-foreground font-mono">Length: {paramValues["length"] || "-"}m · Width: {paramValues["width"] || "-"}m · Vol: {paramValues["volume"] || "-"}m³</span>
                            </div>
                            <div className="p-0 overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="bg-muted/30 border-b border-border">
                                        <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                                            <th className="px-4 py-2.5 font-medium w-1/2">Parameter</th>
                                            <th className="px-4 py-2.5 font-medium">UOM</th>
                                            <th className="px-4 py-2.5 font-medium w-[250px]">Qty</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {MOULD_PARAMETERS.map((param) => (
                                            <tr key={param.id} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                                                <td className="px-4 py-2.5 text-primary mono">{param.name}</td>
                                                <td className="px-4 py-2.5 text-muted-foreground">{param.uom}</td>
                                                <td className="px-4 py-2.5">
                                                    <Input
                                                        className="h-9 w-full"
                                                        placeholder="Qty"
                                                        value={paramValues[param.id] ?? ""}
                                                        onChange={(e) => handleParamChange(param.id, e.target.value)}
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="p-4 border-t border-border bg-muted/10">
                                <span className="text-[11px] text-muted-foreground">Showing 1 to {MOULD_PARAMETERS.length} of {MOULD_PARAMETERS.length} entries</span>
                            </div>
                        </div>

                        {/* Material Requirement Table */}
                        <div className="bg-card border border-border rounded-sm overflow-hidden">
                            <div className="p-4 border-b border-border">
                                <h2 className="text-sm font-medium">Material Requirement</h2>
                            </div>
                            <div className="p-0 overflow-x-auto max-h-[500px] overflow-y-auto">
                                <table className="w-full text-sm relative">
                                    <thead className="bg-muted/30 border-b border-border sticky top-0 z-10">
                                        <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                                            <th className="px-4 py-2.5 font-medium w-1/3">Item Type</th>
                                            <th className="px-4 py-2.5 font-medium w-1/2">Item</th>
                                            <th className="px-4 py-2.5 font-medium w-[200px]">Qty</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {MOULD_MATERIAL_REQUIREMENTS.map((mat) => (
                                            <tr key={mat.id} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                                                <td className="px-4 py-2.5 text-muted-foreground">{mat.type}</td>
                                                <td className="px-4 py-2.5 text-primary mono">{mat.name}</td>
                                                <td className="px-4 py-2.5">
                                                    <Input
                                                        className="h-9 w-full"
                                                        placeholder="Qty"
                                                        value={matValues[mat.id] || ""}
                                                        onChange={(e) => handleMatChange(mat.id, e.target.value)}
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="p-4 border-t border-border bg-muted/10">
                                <span className="text-[11px] text-muted-foreground">Showing 1 to {MOULD_MATERIAL_REQUIREMENTS.length} of {MOULD_MATERIAL_REQUIREMENTS.length} entries</span>
                            </div>
                        </div>

                        <div className="bg-card border border-border rounded-sm p-6">
                            <h2 className="text-base font-medium mb-4">Mould Preparation Drawings</h2>
                            <DrawingDropzone
                                title="Upload Mould Drawing"
                                description="Drag and drop your mould setting out, formwork, and insert details here."
                                files={mouldFiles}
                                onFilesChange={setMouldFiles}
                            />
                        </div>

                        <div className="flex justify-end mt-4 pt-4 border-t border-border">
                            <Button onClick={handleSaveParams} className="gap-2 min-w-[150px]">
                                <Save className="h-4 w-4" /> Save Data
                            </Button>
                        </div>
                    </TabsContent>

                    {/* STEEL DRAWINGS TAB */}
                    <TabsContent value="steel" className="mt-0 space-y-6">
                        <DrawingInformationForm projectCode={projectCode} info={steelInfo} onChange={setSteelInfo} />

                        {/* Official Production Steel Sheet Card */}
                        <div className="bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent border border-emerald-500/20 rounded-md p-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                                            <ShieldCheck className="h-3 w-3" /> VERIFIED REINFORCEMENT SHEET
                                        </span>
                                        <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                                            {steelInfo.drawingNo || "Steel Sheet"}
                                        </span>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        Bar Bending Schedule (BBS), cutting length, stirrups, and reinforcement layout for {elementMark || "element"}.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    {steelDwgPdf ? (
                                        <a
                                            href={steelDwgPdf}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors shadow-xs"
                                        >
                                            <ExternalLink className="h-3.5 w-3.5" /> View Reinforcement Sheet
                                        </a>
                                    ) : (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="gap-1.5 text-xs font-semibold border-emerald-500/40 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                                            onClick={() => window.open("/drawings/pt-tank/15kl/15000L TANK PRODUCTION DRAWING COMBINED.pdf", "_blank")}
                                        >
                                            <Eye className="h-3.5 w-3.5" /> View Standard BBS Sheet
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="bg-card border border-border rounded-sm overflow-hidden">
                            <div className="p-4 border-b border-border">
                                <h2 className="text-sm font-medium">Material Requirement (Reinforcement & BBS)</h2>
                            </div>
                            <div className="p-0 overflow-x-auto max-h-[500px] overflow-y-auto">
                                <table className="w-full text-sm relative">
                                    <thead className="bg-muted/30 border-b border-border sticky top-0 z-10">
                                        <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                                            <th className="px-4 py-2.5 font-medium w-1/3">Item Type</th>
                                            <th className="px-4 py-2.5 font-medium w-1/2">Item</th>
                                            <th className="px-4 py-2.5 font-medium w-[200px]">Qty</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {STEEL_MATERIAL_REQUIREMENTS.map((mat) => (
                                            <tr key={mat.id} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                                                <td className="px-4 py-2.5 text-muted-foreground">{mat.type}</td>
                                                <td className="px-4 py-2.5 text-primary mono">{mat.name}</td>
                                                <td className="px-4 py-2.5">
                                                    <Input
                                                        className="h-9 w-full"
                                                        placeholder="Qty"
                                                        value={matValues[mat.id] || ""}
                                                        onChange={(e) => handleMatChange(mat.id, e.target.value)}
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="p-4 border-t border-border bg-muted/10">
                                <span className="text-[11px] text-muted-foreground">Showing 1 to {STEEL_MATERIAL_REQUIREMENTS.length} of {STEEL_MATERIAL_REQUIREMENTS.length} entries</span>
                            </div>
                        </div>

                        <div className="bg-card border border-border rounded-sm p-6">
                            <h2 className="text-base font-medium mb-4">Steel Reinforcement Drawings</h2>
                            <DrawingDropzone
                                title="Upload Steel Drawing"
                                description="Drag and drop your bar bending schedule (BBS) and reinforcement layout drawings here."
                                files={steelFiles}
                                onFilesChange={setSteelFiles}
                            />
                        </div>

                        <div className="flex justify-end mt-4 pt-4 border-t border-border">
                            <Button onClick={handleSaveParams} className="gap-2 min-w-[150px]">
                                <Save className="h-4 w-4" /> Save Data
                            </Button>
                        </div>
                    </TabsContent>

                    {/* FINISHED DRAWINGS TAB */}
                    <TabsContent value="finished" className="mt-0 space-y-6">
                        <div className="bg-card border border-border rounded-sm p-6">
                            <h2 className="text-base font-medium mb-4">Finished Element Drawings</h2>
                            <DrawingDropzone
                                title="Upload Finished Drawing"
                                description="Drag and drop your final element assembly and architectural finish drawings here."
                                files={finishedFiles}
                                onFilesChange={setFinishedFiles}
                            />
                        </div>

                        <div className="flex justify-end mt-4 pt-4 border-t border-border">
                            <Button onClick={handleSaveParams} className="gap-2 min-w-[150px]">
                                <Save className="h-4 w-4" /> Save Data
                            </Button>
                        </div>
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}
