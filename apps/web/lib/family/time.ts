export function formatWhen(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function initialsFromName(name: string): string {
  const parts = name.replace(/^@/, "").split(/[\s.]+/).filter(Boolean);
  const letters = (parts[0] ?? name).replace(/[^a-zA-Z0-9]/g, "");
  return (letters.slice(0, 2) || "FS").toUpperCase();
}
