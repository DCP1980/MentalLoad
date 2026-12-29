import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "unpdf"],
  experimental: {
    authInterrupts: true,
  },
};

export default nextConfig;
