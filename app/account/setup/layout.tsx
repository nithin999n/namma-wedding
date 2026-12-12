import type { Metadata } from "next";
import { MotionProvider } from "@/components/motion-provider";

export const metadata: Metadata = {
  title: "Set up your profile · Nammawedding",
  robots: { index: false, follow: false },
};

/** Full-screen, distraction-free layout for profile setup (no account tabs). */
export default function SetupLayout({ children }: LayoutProps<"/account/setup">) {
  return <MotionProvider>{children}</MotionProvider>;
}
