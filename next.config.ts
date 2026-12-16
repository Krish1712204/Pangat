import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";

import { checkEnv, envReport } from "./lib/env-check.ts";
import { securityHeaders } from "./lib/security-headers.ts";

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

const baseConfig: NextConfig = {
  poweredByHeader: false,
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

// Before building, check the environment variables. A missing SITE_URL only
// warns (the first Vercel build has no address yet); everything else that is
// missing or wrong stops the build. Messages never show a value.
export default function config(phase: string): NextConfig {
  const onVercel = process.env.VERCEL === "1";
  if (phase === PHASE_PRODUCTION_BUILD) {
    const check = checkEnv(process.env, onVercel);
    const report = envReport(check);
    if (check.errors.length) throw new Error(`\n${report}\n`);
    // The build loads this file more than once: warn only the first time.
    if (report && !process.env.PANGAT_ENV_WARNED) console.warn(`\n${report}\n`);
    process.env.PANGAT_ENV_WARNED = "1";
  }

  const headers = securityHeaders({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    dev: phase === PHASE_DEVELOPMENT_SERVER,
    https: onVercel,
  });
  return {
    ...baseConfig,
    async headers() {
      return [{ source: "/:path*", headers }];
    },
  };
}
