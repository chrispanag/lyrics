import { ReaderSplit } from "@/components/ReaderSplit";

export default function ReaderLayout({
  children,
  catalog,
}: {
  children: React.ReactNode;
  catalog: React.ReactNode;
}) {
  return <ReaderSplit catalog={catalog}>{children}</ReaderSplit>;
}
