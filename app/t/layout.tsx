import type { Metadata, Viewport } from "next";

// Guest pages: never listed by search engines. "same-origin" keeps the
// table's address (with its QR token) away from other sites, but still
// sends it on our own requests.
export const metadata: Metadata = {
  title: "Order at your table",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "same-origin",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#741338",
};

export default function GuestLayout({ children }: LayoutProps<"/t">) {
  return <div className="flex flex-1 flex-col">{children}</div>;
}
