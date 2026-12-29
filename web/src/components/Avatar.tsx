import { avatarPalette, avatarSrc, initials, type Identity } from "@/lib/avatar";
import { cn } from "@/lib/cn";

const SIZES = {
  xs: "size-5 text-[8px]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-20 text-2xl",
} as const;

export function Avatar({
  user,
  size = "sm",
  className,
}: {
  user: Identity;
  size?: keyof typeof SIZES;
  className?: string | undefined;
}) {
  const source = avatarSrc(user);
  const shared = cn("shrink-0 rounded-full", SIZES[size], className);

  if (!source) {
    return (
      <span
        aria-hidden
        className={cn(
          shared,
          "inline-flex items-center justify-center font-semibold",
          avatarPalette(user.id),
        )}
      >
        {initials(user)}
      </span>
    );
  }

  return (
    <img
      src={source}
      alt=""
      loading={size === "lg" ? "eager" : "lazy"}
      decoding="async"
      className={cn(shared, "bg-muted object-cover grayscale")}
    />
  );
}
