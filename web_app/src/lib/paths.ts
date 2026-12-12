/** The base path the app is served under ("" on a computer of your own; see next.config.ts). */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** An address inside this app, for the browser's own requests (fetch does not add the base path). */
export const withBase = (path: string) => `${BASE_PATH}${path}`;
