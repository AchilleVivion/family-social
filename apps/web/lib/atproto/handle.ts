const HANDLE_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const DID_PATTERN = /^did:(plc|web):[a-zA-Z0-9._:%-]+$/;

export function normalizeHandleOrDid(input: string): string | null {
  const value = input.trim().replace(/^@/, "");
  if (!value) return null;
  if (value.startsWith("did:")) {
    return DID_PATTERN.test(value) ? value : null;
  }
  const handle = value.toLowerCase();
  return HANDLE_PATTERN.test(handle) ? handle : null;
}

export function initialsFromHandle(handle: string): string {
  const base = handle.replace(/^@/, "").split(".")[0] ?? handle;
  const letters = base.replace(/[^a-zA-Z0-9]/g, "");
  return (letters.slice(0, 2) || "FS").toUpperCase();
}
