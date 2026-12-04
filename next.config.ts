import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages read live data (sessions, location-visibility toggles) on every request,
  // so we use the classic dynamic rendering model instead of Cache Components.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: {
      // KYC photos and showcase images are up to 10 MB each; a form can carry two.
      bodySizeLimit: "25mb",
    },
  },
};

export default nextConfig;
