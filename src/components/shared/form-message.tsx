import { CircleAlertIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Field- or form-level validation message: inline, announced to assistive tech, no banner chrome. */
export function FormMessage({ className, children, ...props }: React.ComponentProps<"p">) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className={cn("flex items-start gap-1.5 text-xs font-medium text-destructive", className)}
      {...props}
    >
      <CircleAlertIcon aria-hidden className="mt-px size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
