"use client";

import * as React from "react";
import { addDays, format, subDays, startOfDay, endOfDay, startOfMonth, endOfMonth, subMonths } from "date-fns";
import { Calendar as CalendarIcon } from "lucide-react";
import { DateRange } from "react-day-picker";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface DateRangePickerProps extends React.HTMLAttributes<HTMLDivElement> {
  date: DateRange | undefined;
  setDate: (date: DateRange | undefined) => void;
  placeholder?: string;
}

export function DateRangePicker({
  className,
  date,
  setDate,
  placeholder = "Pick a date range",
}: DateRangePickerProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [tempDate, setTempDate] = React.useState<DateRange | undefined>(date);
  const [preset, setPreset] = React.useState<string | null>("Today");

  // Sync tempDate when popover opens/closes
  React.useEffect(() => {
    if (isOpen) {
      setTempDate(date);
    }
  }, [isOpen, date]);

  const PRESETS = [
    {
      label: "Today",
      getValue: () => ({ from: startOfDay(new Date()), to: endOfDay(new Date()) }),
    },
    {
      label: "Yesterday",
      getValue: () => ({ from: startOfDay(subDays(new Date(), 1)), to: endOfDay(subDays(new Date(), 1)) }),
    },
    {
      label: "Last 7 Days",
      getValue: () => ({ from: startOfDay(subDays(new Date(), 7)), to: endOfDay(new Date()) }),
    },
    {
      label: "Previous Month",
      getValue: () => ({ 
        from: startOfMonth(subMonths(new Date(), 1)), 
        to: endOfMonth(subMonths(new Date(), 1)) 
      }),
    },
    {
      label: "This Month",
      getValue: () => {
        const today = new Date();
        return { from: startOfDay(new Date(today.getFullYear(), today.getMonth(), 1)), to: endOfDay(today) };
      },
    },
  ];

  const handleApply = () => {
    setDate(tempDate);
    setIsOpen(false);
  };

  const handlePresetSelect = (presetLabel: string, getValue: () => DateRange) => {
    setPreset(presetLabel);
    setTempDate(getValue());
  };

  return (
    <div className={cn("grid gap-2", className)}>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <Button
            id="date"
            variant={"outline"}
            className={cn(
              "w-full justify-start text-left font-normal bg-card border-border h-9 px-3 rounded-md hover:bg-accent hover:text-accent-foreground transition-all text-xs",
              !date && "text-muted-foreground"
            )}
          >
            <CalendarIcon className="mr-2 h-4 w-4 text-muted-foreground" />
            {date?.from ? (
              date.to ? (
                <>
                  {format(date.from, "LLL dd, yyyy")} - {format(date.to, "LLL dd, yyyy")}
                </>
              ) : (
                format(date.from, "LLL dd, yyyy")
              )
            ) : (
              <span className="text-muted-foreground">{placeholder}</span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-auto p-0 rounded-lg shadow-xl border-border bg-popover text-popover-foreground z-50"
          align="start"
          side="bottom"
          sideOffset={4}
        >
          <div className="flex flex-col md:flex-row">
            {/* Presets Sidebar */}
            <div className="flex flex-col border-b md:border-b-0 md:border-r border-border p-3 w-full md:w-40 bg-muted/30">
              <div className="space-y-1 mb-6 flex-1">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    onClick={() => handlePresetSelect(p.label, p.getValue)}
                    className={cn(
                      "w-full text-left px-2.5 py-1.5 text-xs rounded-md transition-colors font-medium",
                      preset === p.label ||
                        (tempDate?.from?.getTime() === p.getValue().from?.getTime() &&
                          tempDate?.to?.getTime() === p.getValue().to?.getTime())
                        ? "bg-primary text-primary-foreground font-semibold"
                        : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                    )}
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  onClick={() => setPreset("Custom")}
                  className={cn(
                    "w-full text-left px-2.5 py-1.5 text-xs rounded-md transition-colors font-medium mt-2 border border-border",
                    preset === "Custom" || (!preset && tempDate?.from)
                      ? "bg-background text-foreground shadow-xs font-semibold"
                      : "bg-transparent text-muted-foreground hover:bg-background"
                  )}
                >
                  Custom Range
                </button>
              </div>

              {/* Apply / Cancel */}
              <div className="flex flex-col gap-2 mt-auto">
                <div className="flex items-center gap-1.5 mb-2 text-[11px] text-muted-foreground">
                  <div className="flex-1 bg-background border border-border rounded px-1.5 py-1 text-center truncate">
                    {tempDate?.from ? format(tempDate.from, "dd/MM/yyyy") : "From"}
                  </div>
                  <span>-</span>
                  <div className="flex-1 bg-background border border-border rounded px-1.5 py-1 text-center truncate">
                    {tempDate?.to ? format(tempDate.to, "dd/MM/yyyy") : "To"}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={() => setIsOpen(false)}
                    variant="outline"
                    className="flex-1 h-7 text-xs font-medium rounded-md"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleApply}
                    className="flex-1 h-7 text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 rounded-md"
                  >
                    Apply
                  </Button>
                </div>
              </div>
            </div>

            {/* Calendars */}
            <div className="p-3">
              <Calendar
                initialFocus
                mode="range"
                defaultMonth={tempDate?.from}
                selected={tempDate}
                onSelect={(range) => {
                  if (range) {
                    const newRange = { ...range };
                    if (newRange.from) newRange.from = startOfDay(newRange.from);
                    if (newRange.to) newRange.to = endOfDay(newRange.to);
                    setTempDate(newRange);
                  } else {
                    setTempDate(undefined);
                  }
                  setPreset("Custom");
                }}
                numberOfMonths={2}
                className="bg-card"
              />
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
