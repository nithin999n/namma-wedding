import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm, LoginNotice } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <AuthCard
      title="Welcome back"
      subtitle="Log in to see your matches and interests."
      footer={
        <>
          New to Nammawedding?{" "}
          <Link href="/register" className="font-semibold text-primary hover:underline">
            Create a free account
          </Link>
        </>
      }
    >
      <LoginForm
        notice={
          <Suspense fallback={null}>
            <LoginNotice />
          </Suspense>
        }
      />
    </AuthCard>
  );
}
