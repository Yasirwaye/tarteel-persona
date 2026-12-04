// next-pwa ships no types; @types/next-pwa pulled in a whole Next.js 13 (with
// its advisories) just for this signature
declare module "next-pwa" {
  import type { NextConfig } from "next";
  const withPWAInit: (options: Record<string, unknown>) => (config: NextConfig) => NextConfig;
  export default withPWAInit;
}
