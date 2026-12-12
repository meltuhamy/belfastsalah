/// <reference types="vite/client" />

/** The short commit the app was built from (vite.config.ts). */
declare const __APP_COMMIT__: string;

/**
 * True in the dev server, in tests, and in a debug native build
 * (`DEBUG_DAY_PREVIEW=1`). False in a release web bundle, which then
 * compiles the day preview out.
 */
declare const __DEBUG_DAY_PREVIEW__: boolean;
