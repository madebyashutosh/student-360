"use client"

import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  TriangleAlertIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"

// Compact enterprise notification: top-right, semantic accent strip and icon, dismiss button.
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="top-right"
      closeButton
      expand
      visibleToasts={5}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4 text-success" />,
        info: <InfoIcon className="size-4 text-informational" />,
        warning: <TriangleAlertIcon className="size-4 text-warning" />,
        error: <CircleAlertIcon className="size-4 text-destructive" />,
        loading: <Loader2Icon className="size-4 animate-spin text-muted-foreground" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "!items-start !gap-2.5 !rounded-md !border !border-l-[3px] !px-3 !py-2.5 !pr-11 !shadow-lg !shadow-black/10 dark:!shadow-black/40",
          title: "!text-[13px] !leading-snug !font-semibold !text-foreground",
          description: "!text-xs !leading-snug !text-foreground/80 !break-words",
          icon: "!mt-0.5",
          success:
            "!border-success/40 !border-l-success !bg-[color-mix(in_oklab,var(--success)_14%,var(--card))]",
          error:
            "!border-destructive/40 !border-l-destructive !bg-[color-mix(in_oklab,var(--destructive)_14%,var(--card))]",
          warning:
            "!border-warning/40 !border-l-warning !bg-[color-mix(in_oklab,var(--warning)_14%,var(--card))]",
          info:
            "!border-informational/40 !border-l-informational !bg-[color-mix(in_oklab,var(--informational)_14%,var(--card))]",
        },
      }}
      style={
        {
          "--width": "340px",
          "--normal-bg": "var(--elevated)",
          "--normal-text": "var(--foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
