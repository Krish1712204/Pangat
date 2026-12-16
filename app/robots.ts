import type { MetadataRoute } from "next";

// Test launch: no page may be listed. Search engines are allowed to fetch
// pages (so they can read the "noindex" on every page and response), but
// told not to list them. Blocking them here would hide that "noindex".
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" } };
}
