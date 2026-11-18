import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@amaxa/ui",
    "@amaxa/backend",
    "@amaxa/ccpm",
    "@amaxa/validators",
  ],
  typescript: {
    ignoreBuildErrors: true,
  },
  // A team's pages used to live under /{org}/project/{id}. Keep old links,
  // bookmarks and emails working by sending them to /{org}/team/{id}.
  redirects() {
    return Promise.resolve([
      {
        source: "/:workspace/project/:path*",
        destination: "/:workspace/team/:path*",
        permanent: false,
      },
    ]);
  },
};

export default nextConfig;
