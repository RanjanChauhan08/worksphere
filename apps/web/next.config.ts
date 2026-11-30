import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Self-contained server bundle for the Docker image (only the files it needs, no full node_modules).
  output: 'standalone',
};

export default nextConfig;
