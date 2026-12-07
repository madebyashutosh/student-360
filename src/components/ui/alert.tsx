import { XIcon } from "lucide-react"
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

// Persistent inline banner: tinted surface, 3px semantic left strip.
const alertVariants = cva(
  "relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-md border border-l-[3px] px-3 py-2.5 text-sm has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-2.5 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        destructive:
          "border-destructive/40 border-l-destructive bg-[color-mix(in_oklab,var(--destructive)_12%,var(--card))] text-destructive *:data-[slot=alert-description]:text-foreground",
        success:
          "border-success/40 border-l-success bg-[color-mix(in_oklab,var(--success)_12%,var(--card))] text-success *:data-[slot=alert-description]:text-foreground",
        warning:
          "border-warning/40 border-l-warning bg-[color-mix(in_oklab,var(--warning)_12%,var(--card))] text-warning *:data-[slot=alert-description]:text-foreground",
        info:
          "border-informational/40 border-l-informational bg-[color-mix(in_oklab,var(--informational)_12%,var(--card))] text-informational *:data-[slot=alert-description]:text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "col-start-2 grid justify-items-start gap-1 text-sm text-muted-foreground [&_p]:leading-relaxed",
        className
      )}
      {...props}
    />
  )
}

function AlertClose({
  className,
  ...props
}: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label="Dismiss"
      data-slot="alert-close"
      className={cn(
        "absolute top-1.5 right-1.5 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        className
      )}
      {...props}
    >
      <XIcon className="size-[18px]" />
    </button>
  )
}

export { Alert, AlertTitle, AlertDescription, AlertClose }
