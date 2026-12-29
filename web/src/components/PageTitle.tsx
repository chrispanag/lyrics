import { SITE_NAME } from "@/lib/site";

export function PageTitle({ name }: { name?: string | undefined }) {
  return <title>{name ? `${name} — ${SITE_NAME}` : SITE_NAME}</title>;
}
