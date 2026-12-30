import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: process.env.APP_DOMAIN ? [process.env.APP_DOMAIN.split(":")[0] ?? ""] : [],
  serverExternalPackages: ["@electric-sql/pglite", "@netlify/database", "@netlify/blobs", "sharp"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
};

export default nextConfig;
