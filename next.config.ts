import type { NextConfig } from "next";
if (
  process.env.NODE_ENV === "production" &&
  (process.env.PAYMENT_PROVIDER === "mock" || process.env.DEMO_MODE === "true")
)
  throw new Error(
    "Mock payments and demo fixtures are forbidden in production.",
  );
const config: NextConfig = {
  images: {
    // This route validates a stored logo path and only serves active listings.
    localPatterns: [{ pathname: "/api/logo" }, { pathname: "/**", search: "" }],
  },
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  poweredByHeader: false,
  serverExternalPackages: ["midtrans-client"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
export default config;
