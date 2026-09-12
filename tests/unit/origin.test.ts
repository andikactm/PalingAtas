import { afterEach, describe, expect, it, vi } from "vitest";
import { assertOrigin } from "../../src/lib/http";

const host = "paling-atas.vercel.app";
const origin = `https://${host}`;
function request(headers: Record<string, string> = {}) {
  return new Request("http://internal:3000/api/submissions", {
    method: "POST",
    headers: { origin, host, "x-forwarded-host": host, ...headers },
  });
}
afterEach(() => vi.unstubAllEnvs());

describe("checkout Origin validation behind Vercel", () => {
  it.each([
    "http://localhost:3000",
    "https://old-alias.vercel.app",
    "",
    "invalid-url",
  ])(
    "allows the actual same-origin deployment despite stale canonical URL %s",
    (configured) => {
      vi.stubEnv("VERCEL", "1");
      vi.stubEnv("NEXT_PUBLIC_APP_URL", configured);
      expect(assertOrigin(request())).toBe(origin);
    },
  );
  it("supports Vercel Host when X-Forwarded-Host is absent", () => {
    vi.stubEnv("VERCEL", "1");
    const r = request();
    r.headers.delete("x-forwarded-host");
    expect(assertOrigin(r)).toBe(origin);
  });
  it.each([
    "https://evil.example",
    "null",
    "http://paling-atas.vercel.app",
    `${origin}:444`,
    `${origin}/`,
    `${origin}.evil.example`,
  ])("rejects foreign, opaque, or malformed Origin %s", (value) => {
    vi.stubEnv("VERCEL", "1");
    expect(() => assertOrigin(request({ origin: value }))).toThrow("FORBIDDEN");
  });
  it("does not allow the configured canonical Origin to bypass the actual request host", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://other.vercel.app");
    expect(() =>
      assertOrigin(request({ origin: "https://other.vercel.app" })),
    ).toThrow("FORBIDDEN");
  });
  it("rejects a missing Origin", () => {
    vi.stubEnv("VERCEL", "1");
    const r = request();
    r.headers.delete("origin");
    expect(() => assertOrigin(r)).toThrow("FORBIDDEN");
  });
  it.each([
    `${host},evil.example`,
    `${host}@evil.example`,
    `${host}/path`,
    `${host}?query=1`,
    `${host}#fragment`,
  ])("rejects malformed forwarded hosts %s", (value) => {
    vi.stubEnv("VERCEL", "1");
    expect(() => assertOrigin(request({ "x-forwarded-host": value }))).toThrow(
      "FORBIDDEN",
    );
  });
  it("does not trust spoofed forwarded headers outside Vercel", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", origin);
    expect(() =>
      assertOrigin(
        request({
          origin: "https://evil.example",
          host: "evil.example",
          "x-forwarded-host": "evil.example",
        }),
      ),
    ).toThrow("FORBIDDEN");
  });
  it("retains the explicit origin and port check for local development", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3317");
    expect(assertOrigin(request({ origin: "http://localhost:3317" }))).toBe(
      "http://localhost:3317",
    );
    expect(() =>
      assertOrigin(request({ origin: "http://localhost:3000" })),
    ).toThrow("FORBIDDEN");
  });
});
