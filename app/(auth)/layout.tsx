import { Logo } from "@/components/brand/logo";
import { KasutiPattern } from "@/components/brand/kasuti-pattern";
import { MotionProvider } from "@/components/motion-provider";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <MotionProvider>
      <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        {/* Brand panel — desktop only */}
        <aside className="relative hidden overflow-hidden bg-primary text-primary-foreground lg:flex lg:flex-col lg:justify-between lg:p-12">
          <KasutiPattern className="absolute inset-0 h-full w-full text-gold opacity-[0.18]" />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,transparent_0%,var(--maroon-deep)_75%)]"
          />
          <Logo variant="stacked" tone="light" height={120} className="relative self-start" eager />
          <div className="relative max-w-md space-y-5">
            <p className="font-heading text-lg text-gold-soft" lang="kn">
              ಶುಭ ವಿವಾಹ
            </p>
            <p className="font-heading text-5xl leading-[1.05] font-semibold">
              Where Karnataka&apos;s families find their perfect match.
            </p>
            <ul className="space-y-2 text-sm text-primary-foreground/80">
              <li>• Our team monitors profiles and acts quickly on reports</li>
              <li>• Your contact details stay private until you choose</li>
              <li>• Made for Kannadigas, open to all of India</li>
            </ul>
          </div>
          <p className="relative text-xs text-primary-foreground/60">
            © Nammawedding · nammawedding.com
          </p>
        </aside>

        {/* Form panel */}
        <main className="flex flex-col px-5 py-8 sm:px-10 lg:px-16">
          <div className="lg:hidden">
            <Logo height={40} eager />
          </div>
          <div className="flex flex-1 items-center justify-center py-10">{children}</div>
        </main>
      </div>
    </MotionProvider>
  );
}
