import { GraduationCap } from "lucide-react";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { BrandingPanel } from "./auth-visual";
import { JourneyIllustration } from "./journey-illustration";

/** Split-screen frame shared by login, forgot-password and reset-password. */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-svh flex-1 lg:grid-cols-[minmax(420px,0.8fr)_1.2fr]">
      <main className="relative flex flex-col items-center justify-center gap-8 p-6">
        <div className="absolute top-3 right-3">
          <ThemeSwitcher />
        </div>
        <div className="w-full max-w-sm space-y-6">
          <div className="flex items-center gap-2 font-semibold">
            <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <GraduationCap className="size-5" aria-hidden />
            </span>
            <span className="text-lg">Student 360</span>
          </div>
          {children}
        </div>
        <div className="w-full max-w-sm lg:hidden">
          <JourneyIllustration compact />
        </div>
      </main>
      <BrandingPanel />
    </div>
  );
}
