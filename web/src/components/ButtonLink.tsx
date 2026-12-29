"use client";

import type { ComponentProps } from "react";

import { type ButtonSize, type ButtonVariant, buttonClasses } from "@/components/buttonStyles";
import { Link } from "@/lib/navigation";

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <Link className={buttonClasses(variant, size, className)} {...props} />;
}
