
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The pictograms are already small WebP files, and plain addresses let the service worker store them.
  images: { unoptimized: true },
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
};

export default nextConfig;
