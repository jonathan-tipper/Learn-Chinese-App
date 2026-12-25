import withPWAInit from "@ducanh2912/next-pwa";

const withPWA = withPWAInit({
  dest: "public",
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  reloadOnOnline: true,
  disable: process.env.NODE_ENV === "development",
  workboxOptions: {
    disableDevLogs: true,
    runtimeCaching: [
      // Authentication responses and callback URLs must never enter PWA caches.
      {
        urlPattern: ({ url }) => url.pathname === "/login" || url.pathname.startsWith("/auth/"),
        handler: "NetworkOnly",
      },
      // ── Google Fonts CSS ─────────────────────────────────────────────────
      {
        urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
        handler: "StaleWhileRevalidate",
        options: {
          cacheName: "google-fonts-stylesheets",
        },
      },
      // ── Google Fonts files (immutable) ───────────────────────────────────
      {
        urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
        handler: "CacheFirst",
        options: {
          cacheName: "google-fonts-webfonts",
          expiration: { maxAgeSeconds: 365 * 24 * 60 * 60 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      // ── TTS audio — cache so replays work offline ────────────────────────
      {
        urlPattern: /\/api\/voice\/tts/,
        handler: "CacheFirst",
        options: {
          cacheName: "tts-audio",
          expiration: { maxEntries: 50, maxAgeSeconds: 30 * 24 * 60 * 60 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      // ── Stroke order data — never changes ────────────────────────────────
      {
        urlPattern: ({ url }) => url.pathname.startsWith("/strokes/"),
        handler: "CacheFirst",
        options: {
          cacheName: "strokes",
          expiration: { maxEntries: 300 },
          cacheableResponse: { statuses: [200] },
        },
      },
      // ── Static pages — network first, cached for offline ─────────────────
      {
        urlPattern: /^\/(|review|progress|memory)$/,
        handler: "NetworkFirst",
        options: {
          cacheName: "pages",
          networkTimeoutSeconds: 60,
          expiration: { maxAgeSeconds: 24 * 60 * 60 },
        },
      },
      // ── AI chat & session routes — always require live connection ─────────
      {
        urlPattern: /\/api\//,
        handler: "NetworkOnly",
      },
    ],
  },
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Bundling breaks its optional native helper ("bufferUtil.mask is not a function"), and with it all speech.
  serverExternalPackages: ["ws"],
  // Read from disk by character, which file tracing cannot see.
  outputFileTracingIncludes: { "/strokes/[character]": ["./node_modules/hanzi-writer-data/*.json"] },
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      ...["/login", "/auth/:path*"].map((source) => ({
        source,
        headers: [
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
          { key: "Pragma", value: "no-cache" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      })),
    ];
  },
};

export default withPWA(nextConfig);
