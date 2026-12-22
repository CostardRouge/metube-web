// The codename of a version, read from CHANGELOG.md: its heading is
// "## [0.1.0] - 2026-12-22 — Amorce". Pure.

export function codenameOf(changelog: string, version: string): string {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^## \\[${escaped}\\] - \\d{4}-\\d{2}-\\d{2} — (.+)$`, "m").exec(changelog)?.[1]?.trim() ?? "";
}
