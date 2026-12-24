import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type PageSizeOption = "15" | "25" | "50" | "100" | "all";

/** Slices `items` for `page` and `pageSize`, clamping out-of-range pages. */
export function paginateRecords<T>(items: T[], page: number, pageSize: PageSizeOption) {
  const total = items.length;
  if (pageSize === "all") {
    return {
      rows: items,
      total,
      totalPages: 1,
      safePage: 1,
      startIndex: 0,
      endIndex: total,
    };
  }
  const size = Number(pageSize);
  const totalPages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * size;
  const endIndex = Math.min(startIndex + size, total);
  return {
    rows: items.slice(startIndex, endIndex),
    total,
    totalPages,
    safePage,
    startIndex,
    endIndex,
  };
}

function getPageNumbers(currentPage: number, totalPages: number): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, "ellipsis", totalPages];
  }
  if (currentPage >= totalPages - 3) {
    return [1, "ellipsis", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, "ellipsis", currentPage - 1, currentPage, currentPage + 1, "ellipsis", totalPages];
}

/** Shared table pagination bar with page-size selector and page number navigation. */
export function TablePagination({
  total,
  startIndex,
  endIndex,
  safePage,
  totalPages,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  total: number;
  startIndex: number;
  endIndex: number;
  safePage: number;
  totalPages: number;
  pageSize: PageSizeOption;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: PageSizeOption) => void;
}) {
  const pages = getPageNumbers(safePage, totalPages);

  return (
    <div className="px-4 py-2.5 border-t border-border bg-muted/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <span className="whitespace-nowrap">Records per page:</span>
          <Select value={pageSize} onValueChange={(v) => onPageSizeChange(v as PageSizeOption)}>
            <SelectTrigger className="h-7 w-[124px] text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="15" className="text-xs">15 Records</SelectItem>
              <SelectItem value="25" className="text-xs">25 Records</SelectItem>
              <SelectItem value="50" className="text-xs">50 Records</SelectItem>
              <SelectItem value="100" className="text-xs">100 Records</SelectItem>
              <SelectItem value="all" className="text-xs">All Records</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <span className="tabular text-xs text-muted-foreground">
          {total === 0
            ? "Showing 0 of 0 records"
            : `Showing ${startIndex + 1}–${endIndex} of ${total} records`}
        </span>
      </div>

      {pageSize !== "all" && (
        <div className="flex items-center gap-1 flex-wrap justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={safePage <= 1}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            className="h-7 px-2.5 text-xs gap-1"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </Button>

          {pages.map((p, idx) =>
            p === "ellipsis" ? (
              <span key={`ellipsis-${idx}`} className="flex h-7 w-7 items-center justify-center text-muted-foreground">
                <MoreHorizontal className="h-3.5 w-3.5" />
              </span>
            ) : (
              <Button
                key={p}
                type="button"
                variant={p === safePage ? "default" : "outline"}
                size="sm"
                onClick={() => onPageChange(p)}
                aria-current={p === safePage ? "page" : undefined}
                className="h-7 min-w-7 px-2 text-xs tabular"
              >
                {p}
              </Button>
            )
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            className="h-7 px-2.5 text-xs gap-1"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}
