import { useRef } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";

type MasterExcelActionsProps = {
  onExport: () => void;
  onImport: (file: File) => void;
  importing?: boolean;
  exporting?: boolean;
};

export function MasterExcelActions({
  onExport,
  onImport,
  importing = false,
  exporting = false,
}: MasterExcelActionsProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImport(file);
          e.target.value = "";
        }}
      />
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5"
        disabled={importing}
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="h-3.5 w-3.5" />
        {importing ? "Importing…" : "Import Excel"}
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5"
        disabled={exporting}
        onClick={onExport}
      >
        <Download className="h-3.5 w-3.5" />
        {exporting ? "Exporting…" : "Export Excel"}
      </Button>
    </>
  );
}
