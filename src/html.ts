// The one page: a shell the scripts fill. It is painted in its tone and
// written in its language from the first byte — the theme and the language
// are cookies the server reads, so nothing flashes. Its icons are written in
// it: Safari asks for an icon without the session, and a gate in front would
// answer it with a sign-in page.

import { type Lang, STRINGS } from "./i18n.ts";

export type Theme = "system" | "light" | "dark";
export const parseTheme = (value: unknown): Theme => (value === "light" || value === "dark" ? value : "system");

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** JSON for a <script type="application/json">: nothing in it can close the element. */
const data = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

export type Shell = { lang: Lang; theme: Theme; version: string; codename: string; demo: boolean; metubeUrl: string; asset: (path: string) => string; inline: (path: string) => string };

export function shell(s: Shell): string {
  const strings = STRINGS[s.lang];
  const boot = { lang: s.lang, strings, version: s.version, codename: s.codename, demo: s.demo, metubeUrl: s.metubeUrl };
  return `<!doctype html>
<html lang="${s.lang}"${s.theme === "system" ? "" : ` data-theme="${s.theme}"`}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>MeTube</title>
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="${s.theme === "dark" ? "#061a30" : "#ffffff"}" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="${s.theme === "light" ? "#ffffff" : "#061a30"}" media="(prefers-color-scheme: dark)">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="MeTube">
<link rel="icon" href="${s.inline("icons/icon.svg")}" type="image/svg+xml">
<link rel="icon" href="${s.inline("icons/favicon-32.png")}" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${s.inline("icons/apple-touch-icon.png")}">
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">
<link rel="preload" href="/assets/fonts/familjen-grotesk-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${s.asset("app.css")}">
<script type="module" src="/assets/app.js"></script>
</head>
<body>
<a class="skip" href="#main">${escapeHtml(strings.skipToContent)}</a>
<div id="app"></div>
<noscript><p class="blank">${escapeHtml(strings.needsScript)}</p></noscript>
<script type="application/json" id="boot">${data(boot)}</script>
</body>
</html>
`;
}
