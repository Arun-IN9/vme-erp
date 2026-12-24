import * as React from "react";
import { ArrowDown, ArrowUp, Filter } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type SortDir = "asc" | "desc" | null;

export interface ColumnFilterState {
  sortKey: string | null;
  sortDir: SortDir;
  /** column key -> selected values ([] / undefined means "all") */
  selected: Record<string, string[]>;
}

export const emptyColumnFilterState: ColumnFilterState = {
  sortKey: null,
  sortDir: null,
  selected: {},
};

/** Applies the current sort + per-column value filters to a row list. */
export function applyColumnFilters<T>(
  rows: T[],
  state: ColumnFilterState,
  accessor?: (row: T, key: string) => string,
): T[] {
  const getVal = accessor || ((row: any, key: string) => {
    const val = row[key];
    if (val === null || val === undefined) return "";
    return String(val);
  });

  let out = rows.filter((row) =>
    Object.entries(state.selected).every(([key, values]) => {
      if (!values || values.length === 0) return true;
      const rowVal = String(getVal(row, key)).trim().toLowerCase();
      return values.some((v) => String(v).trim().toLowerCase() === rowVal);
    }),
  );
  if (state.sortKey && state.sortDir) {
    const key = state.sortKey;
    const dir = state.sortDir === "asc" ? 1 : -1;
    out = [...out].sort((a, b) =>
      getVal(a, key).localeCompare(getVal(b, key), undefined, { numeric: true, sensitivity: "base" }) * dir,
    );
  }
  return out;
}

export interface ColumnFilterHeaderProps {
  label: string;
  columnKey: string;
  /** every distinct value available for this column */
  options?: string[];
  /** full dataset to auto-derive options from if options not provided */
  data?: readonly any[] | any[];
  state: ColumnFilterState;
  onChange?: (next: ColumnFilterState) => void;
  onStateChange?: React.Dispatch<React.SetStateAction<ColumnFilterState>> | ((next: ColumnFilterState) => void);
  accessor?: (row: any, key: string) => string;
  className?: string;
  extraFilterContent?: React.ReactNode;
  isActive?: boolean;
  alwaysShowSearch?: boolean;
}

export function ColumnFilterHeader({
  label,
  columnKey,
  options: optionsProp,
  data,
  state,
  onChange,
  onStateChange,
  accessor,
  className,
  extraFilterContent,
  isActive,
  alwaysShowSearch = false,
}: ColumnFilterHeaderProps) {
  const handleChange = onChange || onStateChange || (() => {});
  const [optionSearch, setOptionSearch] = React.useState("");

  const getVal = accessor || ((row: any, key: string) => {
    const val = row[key];
    if (val === null || val === undefined) return "";
    return String(val);
  });

  const options = React.useMemo(() => {
    if (optionsProp && optionsProp.length > 0) {
      return Array.from(
        new Set(
          optionsProp
            .filter((o) => o !== undefined && o !== null && String(o).trim() !== "")
            .map((o) => String(o).trim())
        )
      );
    }
    if (data && Array.isArray(data)) {
      const set = new Set<string>();
      data.forEach((item) => {
        const val = getVal(item, columnKey);
        if (val !== undefined && val !== null) {
          const str = String(val).trim();
          if (str) set.add(str);
        }
      });
      return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    return [];
  }, [optionsProp, data, columnKey, getVal]);

  const filteredOptions = React.useMemo(() => {
    if (!optionSearch.trim()) return options;
    const q = optionSearch.toLowerCase();
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, optionSearch]);

  const selected = state.selected[columnKey] || [];
  const isFiltered = selected.length > 0;
  const isSorted = state.sortKey === columnKey && state.sortDir;

  const setSelected = (values: string[]) =>
    handleChange({ ...state, selected: { ...state.selected, [columnKey]: values } });

  const toggle = (value: string) =>
    setSelected(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  const setSort = (dir: SortDir) => handleChange({ ...state, sortKey: dir ? columnKey : null, sortDir: dir });

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <span>{label}</span>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Filter and sort ${label}`}
            className={cn(
              "inline-flex h-5 w-5 items-center justify-center rounded transition-colors hover:bg-muted",
              isFiltered || isSorted || isActive ? "text-primary font-bold" : "text-muted-foreground/60",
            )}
          >
            {isSorted ? (
              state.sortDir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />
            ) : (
              <Filter className={cn("h-3.5 w-3.5", isActive && "text-primary")} />
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-60 p-0 shadow-md">
          <div className="p-1">
            <button
              type="button"
              onClick={() => setSort("asc")}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted font-normal"
            >
              <ArrowUp className="h-4 w-4" /> Sort Ascending
            </button>
            <button
              type="button"
              onClick={() => setSort("desc")}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted font-normal"
            >
              <ArrowDown className="h-4 w-4" /> Sort Descending
            </button>
          </div>
          {extraFilterContent && (
            <div className="border-t border-border p-2 bg-muted/20">
              {extraFilterContent}
            </div>
          )}
          <div className="border-t border-border px-3 py-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Filter {label}</span>
              <span className="flex items-center gap-1 font-normal">
                <Button variant="link" size="sm" className="h-auto p-0 text-xs text-primary" onClick={() => setSelected([])}>
                  All
                </Button>
                <span className="text-muted-foreground">|</span>
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs text-destructive"
                  onClick={() => handleChange({ ...state, selected: { ...state.selected, [columnKey]: [] } })}
                >
                  Clear
                </Button>
              </span>
            </div>
          </div>
          {(alwaysShowSearch || options.length > 5) && (
            <div className="px-3 pb-2">
              <input
                type="text"
                placeholder={`Search ${label}...`}
                value={optionSearch}
                onChange={(e) => setOptionSearch(e.target.value)}
                className="w-full h-7 px-2 text-xs bg-muted/40 border border-border rounded focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          )}
          <div className="max-h-56 space-y-1 overflow-y-auto px-3 pb-3">
            <label className="flex cursor-pointer items-center gap-2 py-0.5 text-sm font-medium">
              <Checkbox
                checked={selected.length === 0}
                onCheckedChange={() => setSelected([])}
              />
              <span>(Select All)</span>
            </label>
            {filteredOptions.map((opt) => (
              <label key={opt} className="flex cursor-pointer items-center gap-2 py-0.5 text-sm">
                <Checkbox checked={selected.includes(opt)} onCheckedChange={() => toggle(opt)} />
                <span className="truncate">{opt || "—"}</span>
              </label>
            ))}
            {filteredOptions.length === 0 && (
              <p className="py-2 text-xs text-muted-foreground text-center">
                {options.length === 0 ? "No values" : "No matching values"}
              </p>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
