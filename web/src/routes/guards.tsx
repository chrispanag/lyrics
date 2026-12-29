"use client";

import { useCommon } from "@/i18n/common";
import type { ReactNode } from "react";

import { useSignInHref } from "@/auth/returnTo";
import { useAuth } from "@/auth/useAuth";
import { PageTitle } from "@/components/PageTitle";
import { Spinner } from "@/components/ui";
import { Redirect, usePathname } from "@/lib/navigation";
import { hasRole } from "@/lib/types";

export function RequireAuth({ title, children }: { title: string; children: ReactNode }) {
  const { user, loading } = useAuth();
  const signIn = useSignInHref();

  if (loading) return <Waiting title={title} />;
  if (!user) return <Redirect href={signIn} />;
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const t = useCommon();

  const { user, loading } = useAuth();

  if (loading) return <Waiting title={t.admin} />;
  if (!hasRole(user?.role, "admin")) return <Redirect href="/" />;
  return <>{children}</>;
}

export function Waiting({ title }: { title: string }) {
  return (
    <>
      <PageTitle name={title} />
      <Spinner />
    </>
  );
}

const UNVERIFIED_ROUTES = new Set(["/verify-email", "/forgot-password"]);

export function VerificationGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();

  if (!loading && user && !user.email_verified_at && !UNVERIFIED_ROUTES.has(pathname)) {
    return <Redirect href="/verify-email" />;
  }
  return <>{children}</>;
}
