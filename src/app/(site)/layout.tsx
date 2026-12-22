// The pages in this group render their own header (or none); the old marketing navbar and footer are not used.
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return <main className="flex-1">{children}</main>;
}
