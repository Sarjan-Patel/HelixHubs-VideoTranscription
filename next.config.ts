import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Increase body size limit for large audio uploads (default is 4MB)
  experimental: {
    serverActions: {
      bodySizeLimit: '30mb',
    },
  },
  // Extend API route timeout for long transcriptions
  serverExternalPackages: ['openai'],
};

export default nextConfig;
