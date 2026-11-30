import type { NextConfig } from "next";

/** Short address for students. It forwards to the main site, so sign-ins saved there keep working. */
const SHORT_HOST = "wordquest-il.vercel.app";
const MAIN = "https://practice-materials.vercel.app";
const onShortHost = [{ type: "host" as const, value: SHORT_HOST }];

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/", has: onShortHost, destination: `${MAIN}/word-quest`, permanent: false },
      // A class code: wordquest-il.vercel.app/ABC-1234 → that class's join page.
      { source: "/:code([A-Za-z]{3}-?[0-9]{4})", has: onShortHost, destination: `${MAIN}/word-quest/join/:code`, permanent: false },
      { source: "/:path((?!_next|api).*)", has: onShortHost, destination: `${MAIN}/word-quest`, permanent: false },
    ];
  },
};

export default nextConfig;
