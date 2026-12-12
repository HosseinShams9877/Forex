/**
 * Client-safe configuration. These values are deliberately limited to
 * NEXT_PUBLIC_* variables: importing this file in a client component must
 * never pull server secrets into the bundle.
 */

export const publicConfig = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? "Forex Platform",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL,
} as const;

export type PublicConfig = typeof publicConfig;
