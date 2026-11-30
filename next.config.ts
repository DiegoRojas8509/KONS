import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // The ".nosync" suffix keeps iCloud from syncing (and duplicating) build output: this folder lives in Documents.
  distDir: ".next.nosync",
  cacheComponents: true,
  // One-step signup sends every artwork photo in a single Server Action. Vercel caps request bodies at 4.5 MB.
  experimental: {
    serverActions: { bodySizeLimit: "4.5mb" },
  },
  partialPrefetching: true,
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
