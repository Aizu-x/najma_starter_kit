import path from "node:path";

import type { NextConfig } from "next";

/* Where the app is served from.
   - On a computer of your own: http://localhost:3000, no base path.
   - In the hosted Jupyter workspace the page is reached through Jupyter's proxy, at
     /user/<team>/proxy/absolute/3000. Jupyter sets JUPYTERHUB_SERVICE_PREFIX, so the base path is
     worked out at build time. Set BASE_PATH yourself to override it (BASE_PATH="" for none). */
const port = process.env.PORT || "3000";
const hub = process.env.JUPYTERHUB_SERVICE_PREFIX; // e.g. "/user/team-031/"
const wanted = (process.env.BASE_PATH ?? (hub ? `${hub}proxy/absolute/${port}` : "")).replace(/\/+$/, "");
const basePath = wanted.startsWith("/") ? wanted : ""; // anything else is not a usable web path

const nextConfig: NextConfig = {
  basePath,
  /* The browser needs the base path for its own requests to /api. */
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    /* Name this folder as the root, so Next.js does not pick up a lockfile
       from a folder above it. */
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
