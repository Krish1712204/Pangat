import type { NextConfig } from "next";

// Dish photos for guest phones are shrunk by Next.js. Only photos from OUR
// Supabase project's public menu-photos folder are allowed. Photo names never
// change (a new photo gets a new name), so the shrunk copies can be kept a year.
function menuPhotoPattern() {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return [];
  const url = new URL(raw);
  return [
    {
      protocol: url.protocol.replace(":", "") as "http" | "https",
      hostname: url.hostname,
      port: url.port,
      pathname: "/storage/v1/object/public/menu-photos/**",
      search: "",
    },
  ];
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: menuPhotoPattern(),
    // Very few sizes: the 88 px dish photo, at 1x (96) and 2x (192).
    imageSizes: [96, 192],
    deviceSizes: [640],
    qualities: [70],
    formats: ["image/webp"],
    minimumCacheTTL: 31_536_000,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
