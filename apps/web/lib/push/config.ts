export type VapidConfig = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

function trimEnv(name: string): string {
  return process.env[name]?.trim() ?? "";
}

/** Public VAPID key for the browser. Empty when push is not configured. */
export function getVapidPublicKey(): string | null {
  const key = trimEnv("VAPID_PUBLIC_KEY") || trimEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY");
  return key || null;
}

export function getVapidConfig(): VapidConfig | null {
  const publicKey = getVapidPublicKey();
  const privateKey = trimEnv("VAPID_PRIVATE_KEY");
  if (!publicKey || !privateKey) return null;
  const subject = trimEnv("VAPID_SUBJECT") || trimEnv("NEXT_PUBLIC_APP_URL");
  if (!subject) return null;
  return { publicKey, privateKey, subject };
}

export function pushIsConfigured(): boolean {
  return getVapidConfig() !== null;
}
