"use client";

import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** The one search field: leading icon, and a clear button whenever it has text. */
export function SearchInput({
  value,
  onValueChange,
  onClear,
  className,
  inputClassName,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Runs after the field is cleared, for callers that apply a search on submit rather than on change. */
  onClear?: () => void;
  inputClassName?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        {...props}
        type="text"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        className={cn("pr-9 pl-8", inputClassName)}
      />
      {value !== "" && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          // Inset inside the input so hover/focus states stay within its border box.
          className="absolute top-1/2 right-0.5 size-6 -translate-y-1/2"
          onClick={() => {
            onValueChange("");
            onClear?.();
          }}
          aria-label="Clear search"
        >
          <X />
        </Button>
      )}
    </div>
  );
}
