import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { RegisterForm, RegisterFormFromUrl } from "@/components/auth/register-form";

export const metadata: Metadata = {
  title: "Register free",
  description: "Create a free Nammawedding profile for yourself or a family member and start finding Kannadiga matches across Karnataka.",
  alternates: { canonical: "/register" },
};

export default function RegisterPage() {
  return (
    <AuthCard
      title="Begin your journey"
      subtitle="Create a free account. We'll email you a code to verify it."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-primary hover:underline">
            Log in
          </Link>
        </>
      }
    >
      {/* The page stays static; the visitor's choices (?lookingFor=…) are read in the browser. */}
      <Suspense fallback={<RegisterForm />}>
        <RegisterFormFromUrl />
      </Suspense>
    </AuthCard>
  );
}
