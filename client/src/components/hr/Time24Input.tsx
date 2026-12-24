import React, { useRef, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface Time24InputProps {
  value?: string; // "HH:mm" or ""
  onChange: (val: string) => void;
  className?: string;
  onEnterNext?: () => void;
  disabled?: boolean;
  placeholder?: string;
}

export function Time24Input({
  value = "",
  onChange,
  className,
  onEnterNext,
  disabled = false,
  placeholder = "--:--",
}: Time24InputProps) {
  const [hours, setHours] = useState<string>("");
  const [minutes, setMinutes] = useState<string>("");

  const hourRef = useRef<HTMLInputElement>(null);
  const minuteRef = useRef<HTMLInputElement>(null);

  /*
   * Used to prevent parent-controlled value from overwriting
   * what the user is currently typing.
   */
  const isEditingRef = useRef(false);

  /*
   * Prevents duplicate parent updates.
   */
  const lastEmittedValueRef = useRef<string>(value);

  // ---------------------------------------------------------
  // Sync value from parent
  // ---------------------------------------------------------
  useEffect(() => {
    if (isEditingRef.current) {
      return;
    }

    if (value && value.includes(":")) {
      const [h, m] = value.split(":");

      setHours(h ?? "");
      setMinutes(m ?? "");
    } else {
      setHours("");
      setMinutes("");
    }

    lastEmittedValueRef.current = value;
  }, [value]);

  // ---------------------------------------------------------
  // Emit completed time
  // ---------------------------------------------------------
  const emitTime = (h: string, m: string) => {
    if (h === "" && m === "") {
      if (lastEmittedValueRef.current !== "") {
        lastEmittedValueRef.current = "";
        onChange("");
      }

      return true;
    }

    if (h === "" || m === "") {
      return false;
    }

    const hNum = Number(h);
    const mNum = Number(m);

    // Validate HH
    if (
      !Number.isInteger(hNum) ||
      hNum < 0 ||
      hNum > 23
    ) {
      return false;
    }

    // Validate MM
    if (
      !Number.isInteger(mNum) ||
      mNum < 0 ||
      mNum > 59
    ) {
      return false;
    }

    const formatted = `${String(hNum).padStart(2, "0")}:${String(
      mNum
    ).padStart(2, "0")}`;

    if (lastEmittedValueRef.current !== formatted) {
      lastEmittedValueRef.current = formatted;
      onChange(formatted);
    }

    return true;
  };

  // ---------------------------------------------------------
  // Hours change
  // ---------------------------------------------------------
  const handleHoursChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    isEditingRef.current = true;

    const raw = e.target.value
      .replace(/\D/g, "")
      .slice(0, 2);

    // User cleared HH
    if (raw === "") {
      setHours("");

      // Only clear parent when both parts are empty
      if (minutes === "") {
        lastEmittedValueRef.current = "";
        onChange("");
      }

      return;
    }

    // -------------------------------------------------------
    // First digit
    // -------------------------------------------------------
    if (raw.length === 1) {
      const num = Number(raw);

      /*
       * 3-9 cannot be the first digit of a 24-hour value
       * except as 03-09.
       *
       * Example:
       * 3 -> 03
       * 8 -> 08
       */
      if (num >= 3 && num <= 9) {
        const padded = `0${num}`;

        setHours(padded);

        // Move to minutes
        requestAnimationFrame(() => {
          minuteRef.current?.focus();
          minuteRef.current?.select();
        });

        // Only emit if minutes are already complete
        if (minutes.length === 2) {
          emitTime(padded, minutes);
        }

        return;
      }

      /*
       * 0, 1 and 2 are kept as a single digit because
       * they can be followed by another digit.
       *
       * 1 -> wait
       * 2 -> wait
       *
       * This is the important part.
       */
      setHours(raw);
      return;
    }

    // -------------------------------------------------------
    // Two digits
    // -------------------------------------------------------
    if (raw.length === 2) {
      const hour = Number(raw);

      /*
       * Valid:
       * 00 - 23
       *
       * Invalid:
       * 24 - 99
       */
      if (hour > 23) {
        return;
      }

      setHours(raw);

      /*
       * Only update parent if minutes are also complete.
       */
      if (minutes.length === 2) {
        emitTime(raw, minutes);
      }

      /*
       * Move automatically to MM.
       */
      requestAnimationFrame(() => {
        minuteRef.current?.focus();
        minuteRef.current?.select();
      });

      return;
    }
  };

  // ---------------------------------------------------------
  // Minutes change
  // ---------------------------------------------------------
  const handleMinutesChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    isEditingRef.current = true;

    const raw = e.target.value
      .replace(/\D/g, "")
      .slice(0, 2);

    // User cleared MM
    if (raw === "") {
      setMinutes("");

      return;
    }

    // -------------------------------------------------------
    // First digit
    // -------------------------------------------------------
    if (raw.length === 1) {
      const num = Number(raw);

      /*
       * 6-9 can only mean:
       *
       * 6 -> 06
       * 7 -> 07
       * 8 -> 08
       * 9 -> 09
       */
      if (num >= 6 && num <= 9) {
        const padded = `0${num}`;

        setMinutes(padded);

        if (hours.length === 2) {
          emitTime(hours, padded);
        }

        requestAnimationFrame(() => {
          if (onEnterNext) {
            onEnterNext();
          }
        });

        return;
      }

      /*
       * 0-5 can be followed by another digit.
       */
      setMinutes(raw);
      return;
    }

    // -------------------------------------------------------
    // Two digits
    // -------------------------------------------------------
    if (raw.length === 2) {
      const minute = Number(raw);

      /*
       * Valid:
       * 00 - 59
       */
      if (minute > 59) {
        return;
      }

      setMinutes(raw);

      /*
       * HH must also be complete.
       */
      if (hours.length === 2) {
        emitTime(hours, raw);
      }

      if (onEnterNext) {
        requestAnimationFrame(() => {
          onEnterNext();
        });
      }
    }
  };

  // ---------------------------------------------------------
  // Hours blur
  // ---------------------------------------------------------
  const handleHoursBlur = (
    e: React.FocusEvent<HTMLInputElement>
  ) => {
    /*
     * IMPORTANT:
     *
     * If focus is moving from HH to MM,
     * do NOT format HH yet.
     *
     * This prevents:
     *
     * 2 -> 02
     *
     * while the user is still working with the component.
     */
    if (e.relatedTarget === minuteRef.current) {
      return;
    }

    /*
     * Only format a single digit when the user is actually
     * leaving the complete time input.
     */
    if (hours.length === 1) {
      const num = Number(hours);

      if (num >= 0 && num <= 9) {
        const padded = `0${num}`;

        setHours(padded);

        if (minutes.length === 2) {
          emitTime(padded, minutes);
        }
      }
    }

    isEditingRef.current = false;
  };

  // ---------------------------------------------------------
  // Minutes blur
  // ---------------------------------------------------------
  const handleMinutesBlur = (
    e: React.FocusEvent<HTMLInputElement>
  ) => {
    /*
     * If focus is moving back to HH, don't format MM.
     */
    if (e.relatedTarget === hourRef.current) {
      return;
    }

    if (minutes.length === 1) {
      const num = Number(minutes);

      if (num >= 0 && num <= 9) {
        const padded = `0${num}`;

        setMinutes(padded);

        if (hours.length === 2) {
          emitTime(hours, padded);
        }
      }
    }

    isEditingRef.current = false;
  };

  // ---------------------------------------------------------
  // Hours keyboard
  // ---------------------------------------------------------
  const handleHoursKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === "Enter" || e.key === "ArrowRight") {
      e.preventDefault();

      /*
       * If user typed:
       *
       * 2
       *
       * and presses Enter/ArrowRight,
       * convert it to 02.
       */
      if (hours.length === 1) {
        const padded = hours.padStart(2, "0");

        setHours(padded);

        if (minutes.length === 2) {
          emitTime(padded, minutes);
        }
      }

      minuteRef.current?.focus();
      minuteRef.current?.select();
    }
  };

  // ---------------------------------------------------------
  // Minutes keyboard
  // ---------------------------------------------------------
  const handleMinutesKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === "Enter") {
      e.preventDefault();

      let finalMinutes = minutes;

      if (minutes.length === 1) {
        finalMinutes = minutes.padStart(2, "0");
        setMinutes(finalMinutes);
      }

      if (hours.length === 1) {
        const finalHours = hours.padStart(2, "0");

        setHours(finalHours);

        emitTime(finalHours, finalMinutes);
      } else {
        emitTime(hours, finalMinutes);
      }

      isEditingRef.current = false;

      if (onEnterNext) {
        onEnterNext();
      }

      return;
    }

    if (e.key === "Backspace" && !minutes) {
      e.preventDefault();

      hourRef.current?.focus();
      hourRef.current?.select();

      return;
    }

    if (e.key === "ArrowLeft") {
      e.preventDefault();

      hourRef.current?.focus();
      hourRef.current?.select();
    }
  };

  // ---------------------------------------------------------
  // Render
  // ---------------------------------------------------------
  return (
    <div
      className={cn(
        "flex items-center h-8 px-2 rounded-md border border-input",
        "bg-background ring-offset-background",
        "focus-within:ring-2 focus-within:ring-ring",
        "focus-within:ring-offset-1",
        "text-xs w-28 justify-center shadow-xs",
        disabled &&
        "opacity-50 pointer-events-none bg-muted",
        className
      )}
    >
      {/* HOURS */}
      <input
        ref={hourRef}
        type="text"
        inputMode="numeric"
        placeholder="HH"
        aria-label="Hours (00-23)"
        disabled={disabled}
        value={hours}
        onFocus={() => {
          isEditingRef.current = true;
        }}
        onChange={handleHoursChange}
        onBlur={handleHoursBlur}
        onKeyDown={handleHoursKeyDown}
        className="
          w-7
          text-center
          outline-none
          bg-transparent
          font-mono
          text-xs
          font-semibold
          placeholder:text-muted-foreground/40
        "
      />

      <span className="text-muted-foreground/80 font-mono font-bold select-none px-0.5">
        :
      </span>

      {/* MINUTES */}
      <input
        ref={minuteRef}
        type="text"
        inputMode="numeric"
        placeholder="mm"
        aria-label="Minutes (00-59)"
        disabled={disabled}
        value={minutes}
        onFocus={() => {
          isEditingRef.current = true;
        }}
        onChange={handleMinutesChange}
        onBlur={handleMinutesBlur}
        onKeyDown={handleMinutesKeyDown}
        className="
          w-7
          text-center
          outline-none
          bg-transparent
          font-mono
          text-xs
          font-semibold
          placeholder:text-muted-foreground/40
        "
      />
    </div>
  );
}