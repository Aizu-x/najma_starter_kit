// Where the app is served from.
// - On your own computer: http://localhost:3000 (no base path).
// - In the hosted Jupyter workspace: the page is reached through Jupyter's proxy, at
//   /user/<team>/proxy/absolute/3000 . Jupyter sets JUPYTERHUB_SERVICE_PREFIX, so this is worked out
//   automatically. Set BASE_PATH yourself to override it (BASE_PATH="" for none).
const port = process.env.PORT || "3000";
const hub = process.env.JUPYTERHUB_SERVICE_PREFIX; // e.g. "/user/team-031/"
const wanted = (process.env.BASE_PATH ?? (hub ? `${hub}proxy/absolute/${port}` : "")).replace(/\/+$/, "");
const basePath = wanted.startsWith("/") ? wanted : ""; // anything else is not a usable web path

/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  devIndicators: false,
  poweredByHeader: false,
};

export default nextConfig;
