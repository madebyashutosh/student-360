import { GraduationCap } from "lucide-react";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { BrandingPanel } from "./auth-visual";

/** Split-screen frame shared by login, forgot-password and reset-password. */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-svh flex-1 lg:grid-cols-[1.1fr_1fr]">
      <BrandingPanel />
      <main className="relative flex items-center justify-center p-6">
        <div className="absolute top-3 right-3">
          <ThemeSwitcher />
        </div>
        <div className="w-full max-w-sm space-y-6">
          <div className="flex items-center gap-2 font-semibold lg:hidden">
            <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <GraduationCap className="size-4" aria-hidden />
            </span>
            Student 360
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
