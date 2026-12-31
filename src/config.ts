// The one place the environment is read, checked at boot (C16). Pure:
// readConfig takes the variables and answers a Config or every problem at once.

export type Config = {
  port: number;
  /** The address listened on: every interface in the image, this machine alone anywhere else. */
  host: string;
  /** MeTube's address, no trailing slash. Empty in demo mode. */
  metubeUrl: string;
  /** METUBE_URL=demo: a made-up library served by this process, nothing contacted. */
  demo: boolean;
  /** Sent to MeTube on every request, when it sits behind Basic auth or Cloudflare Access. */
  username: string;
  password: string;
  accessClientId: string;
  accessClientSecret: string;
  /** Where playback positions and channel names are kept. */
  dataDir: string;
  subtitleLangs: string[];
  /** Ask YouTube for the channel of each video, and for the views and likes of the one opened (titles and thumbnails need nothing). */
  channelLookup: boolean;
  /** Request headers naming the signed-in person, first one present wins: each gets their own positions. */
  profileHeaders: string[];
  /** Whose the videos are when nobody claimed them: the person those headers name for the main account. Empty: nobody's. */
  mainProfile: string;
  /** MeTube's own page, for the menu's "Open MeTube". Empty: no link. */
  metubePublicUrl: string;
  /** Outside production the pages' files are read again at each request, so an edit shows on reload. */
  dev: boolean;
};

export class ConfigError extends Error {
  problems: string[];
  constructor(problems: string[]) {
    super(`Configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.problems = problems;
  }
}

const list = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/** A person as a header names them, or as MAIN_PROFILE does: the same spelling for both. */
export const profileName = (value: string | undefined): string => (value ?? "").trim().toLowerCase().slice(0, 120);

export function readConfig(env: Record<string, string | undefined>): Config {
  const problems: string[] = [];
  const raw = (env.METUBE_URL ?? "").trim();
  const demo = raw.toLowerCase() === "demo";
  let metubeUrl = "";
  if (!raw) problems.push("METUBE_URL is missing: MeTube's address (http://metube:8081), or demo");
  else if (!demo) {
    try {
      const url = new URL(raw);
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("scheme");
      if (url.username || url.password) problems.push("METUBE_URL carries credentials: use METUBE_USERNAME and METUBE_PASSWORD");
      metubeUrl = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
    } catch {
      problems.push(`METUBE_URL is not an http(s) address: ${raw}`);
    }
  }

  const port = Number(env.PORT ?? "4320");
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push(`PORT is not a port: ${env.PORT}`);

  const accessClientId = (env.CF_ACCESS_CLIENT_ID ?? "").trim();
  const accessClientSecret = (env.CF_ACCESS_CLIENT_SECRET ?? "").trim();
  if (!accessClientId !== !accessClientSecret) problems.push("CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET go together");

  // As yt-dlp writes them in the file's name, case included (pt-BR, zh-Hans).
  const subtitleLangs = (env.SUBTITLE_LANGS ?? "fr,en")
    .split(",")
    .map((l) => l.trim())
    .filter(Boolean);
  const badLang = subtitleLangs.find((l) => !/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(l));
  if (badLang) problems.push(`SUBTITLE_LANGS holds something that is not a language code: ${badLang}`);

  const lookup = (env.CHANNEL_LOOKUP ?? "on").trim().toLowerCase();
  if (lookup !== "on" && lookup !== "off") problems.push(`CHANNEL_LOOKUP is on or off, not ${lookup}`);

  const profileHeaders = list(env.PROFILE_HEADERS);
  const badHeader = profileHeaders.find((h) => !/^[a-z0-9-]+$/.test(h));
  if (badHeader) problems.push(`PROFILE_HEADERS holds something that is not a header name: ${badHeader}`);

  const mainProfile = profileName(env.MAIN_PROFILE);
  if (mainProfile && !profileHeaders.length && !demo) problems.push("MAIN_PROFILE needs PROFILE_HEADERS: without them nobody is told apart");

  const publicUrl = (env.METUBE_PUBLIC_URL ?? "").trim();
  if (publicUrl && !/^https?:\/\/[^\s]+$/.test(publicUrl)) problems.push(`METUBE_PUBLIC_URL is not an http(s) address: ${publicUrl}`);

  if (problems.length) throw new ConfigError(problems);
  // The pages have no sign-in: outside the image, where a gate stands in front, nobody else on the network gets them.
  const dev = env.NODE_ENV !== "production";
  return {
    port,
    host: (env.HOST ?? "").trim() || (dev ? "127.0.0.1" : "0.0.0.0"),
    metubeUrl,
    demo,
    username: env.METUBE_USERNAME ?? "",
    password: env.METUBE_PASSWORD ?? "",
    accessClientId,
    accessClientSecret,
    dataDir: (env.DATA_DIR ?? "data").trim() || "data",
    subtitleLangs,
    channelLookup: lookup === "on" && !demo,
    profileHeaders,
    mainProfile,
    metubePublicUrl: publicUrl,
    dev,
  };
}
