# MeTube Web

A watching room for a self-hosted [MeTube](https://github.com/alexta69/metube), in the browser:
what MeTube downloaded, by channel, ready to play, with what to resume and what is still
downloading. Stop a video on the laptop, pick it up on the phone, delete it once watched.

MeTube's own page is made for downloading. This one is made for watching. It is the third of a
small family, with [MeTube Sender](https://github.com/CostardRouge/metube-extension) (a Chrome
extension that sends videos to MeTube) and MeTube TV (an Android TV app, which this one mirrors).

![The library: a switch between my videos and everyone's, the lists and channels on the left, a wall of pictures, blue where they were watched](docs/screenshots/library.jpg)

| The player | On a phone, in French |
| --- | --- |
| ![The player with what comes next](docs/screenshots/player.jpg) | ![The library at phone width](docs/screenshots/phone.jpg) |

The screenshots show the demo library: made-up titles and channels, drawn covers.

## What it does

- **The library** is a wall of pictures that says what was watched: a picture is printed in blue,
  like a cyanotype, up to the minute where the video stopped, and stays in colour where there is
  something left to see. It opens on the video you left unfinished last, then what is downloading
  (progress, speed and time left, live) and what was never started; what was watched waits at the
  bottom, with the room it takes. On the side, the lists and the channels, with what is left to
  watch in each, and a search by title or channel.
- **The player** resumes where the video stopped, on whichever device it is opened. Subtitles when
  MeTube has them, speed, repeat, picture in picture, full screen, AirPlay where the browser
  offers it, and the system's media keys. Under the title, the channel's other
  videos one click away, the views and likes on YouTube, and links to the original pages.
- **It goes on while you browse**: back in the library, a video that plays moves to a corner of the
  page (a bar at the bottom on a phone), and its picture turns blue as it goes.
- **An app on the phone**: add it to the home screen (its icon and name work behind a sign-in gate
  too). Without a network it opens on the library as it was last read; videos need the connection.
- **My videos, or everyone's**, when several people share it: a switch above the lists. The videos
  whose link you pasted are yours, any other can be added to yours from its menu, and the lists and
  the channels follow the switch. What to resume, the favourites and the search look everywhere.
- **Favourites**, per person, with their own list. A favourite keeps its colours once watched.
- **At the end of a video**: keep it, watch it again, delete it from MeTube, or play the next one.
  *Keep* has the focus, so Enter never deletes by accident.
- **Add** a video or a playlist by pasting its link. `/?add=<link>` opens the same sheet, for a
  share sheet or a shortcut.
- On each video: mark as watched or unwatched, download the file, open the original page, delete.
- English and French, light and dark, everything reachable from the keyboard, installable on a
  phone's home screen.

## Try it

Node 22.18 or newer (`.nvmrc` says 26). Nothing to install to run it: the server has no dependency.

```bash
npm run demo
```

Then open http://localhost:4320. The demo is a made-up library served by the process itself:
nothing is contacted, and one video is downloading when it starts.

Against a real MeTube:

```bash
METUBE_URL=http://localhost:8081 npm start
```

## Keyboard

| Key | Does |
| --- | --- |
| `/` | Search |
| `A` | Add a video |
| `←` `→` `↑` `↓` | Move between the videos; in the player, seek 5 s and change the volume |
| `Space` or `K` | Play or pause |
| `J` `L` | Back or forward 10 seconds |
| `0`–`9` | Jump to a tenth of the video |
| `F` `M` `C` `P` | Full screen, mute, subtitles, picture in picture |
| `R` | Repeat |
| `H` | Add to or remove from favourites |
| `<` `>` | Slower or faster |
| `N` | Next video |
| `Esc` | Back to the library |
| `?` | This list, in the page |

## Settings

Every variable is read once, at boot, and a wrong one stops the server with the list of what is
wrong. `.env.dist` has them all.

| Variable | Default | What it is |
| --- | --- | --- |
| `METUBE_URL` | required | MeTube's address as the server reaches it, or `demo` |
| `METUBE_PUBLIC_URL` | none | MeTube's own page, for the menu's *Open MeTube* |
| `METUBE_USERNAME`, `METUBE_PASSWORD` | none | Basic auth, when MeTube asks for it |
| `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` | none | A Cloudflare Access service token, when MeTube is reached through Access |
| `DATA_DIR` | `data` (`/data` in the image) | Where positions, favourites, whose each video is, channel names, views and likes are kept |
| `SUBTITLE_LANGS` | `fr,en` | Subtitle languages looked for beside a video, as yt-dlp names them |
| `CHANNEL_LOOKUP` | `on` | `off` stops asking YouTube for channel names, views and likes |
| `PROFILE_HEADERS` | none | Headers naming the signed-in person, so each has their own positions and favourites |
| `MAIN_PROFILE` | none | Whose the videos are when nobody claimed them (those already there, those sent from MeTube's page or its extension): that person as the header names them. Without it, they show under *Everyone* only |
| `PORT` | `4320` | |
| `HOST` | `127.0.0.1`, and `0.0.0.0` in the image | The address listened on: this machine only, unless it runs as the image behind a gate |

For subtitles, MeTube must write them: see `YTDL_OPTIONS` in
[MeTube Sender's README](https://github.com/CostardRouge/metube-extension#readme). MeTube only
erases a file on delete with `DELETE_FILE_ON_TRASHCAN=ask` (or `true`); otherwise the page says
the server kept it.

## Deploying

It ships as an image, `ghcr.io/costardrouge/metube-web`. `docker-compose.yml` is an example
beside a MeTube.

**The pages have no sign-in of their own.** Whoever reaches them can watch, add and delete what
MeTube holds, so put them behind the same gate as MeTube itself (a reverse proxy with
authentication, Cloudflare Access, oauth2-proxy) and publish no port. When that gate writes the
person's email in a header, name the header in `PROFILE_HEADERS` and each person keeps their own
positions, favourites and videos; leave it empty when the port is reachable without the gate,
because anyone could then write that header. This separates what each person sees first; it
protects nothing: everyone still sees, and can delete, every video.

There is no account to create and no provider to choose here: the gate you already have does it.

| Gate | `PROFILE_HEADERS` |
| --- | --- |
| Cloudflare Access | `cf-access-authenticated-user-email` |
| oauth2-proxy in front (any OIDC provider: Google, Keycloak, Authentik…) | `x-forwarded-email` |
| oauth2-proxy or Authelia asked by the reverse proxy (forward auth) | `x-auth-request-email` or `remote-email`, once the proxy copies it |
| Basic auth | the header your proxy writes the user name in |

Basic auth with Caddy, for instance, with `PROFILE_HEADERS=x-forwarded-user` and
`MAIN_PROFILE=camille`:

```
videos.example.org {
	basic_auth {
		camille <what `caddy hash-password` prints>
		alex <the same for the second person>
	}
	reverse_proxy metube-web:4320 {
		header_up X-Forwarded-User {http.auth.user.id}
	}
}
```

## What it talks to

- **Your MeTube**: `GET /version`, `GET /history`, `POST /add`, `POST /delete`, and the files under
  `/download/` and `/audio_download/`, which the server pipes to the browser with their ranges.
  A redirect is never followed: it means a sign-in page is in the way, and the page says so.
- **YouTube**, and only for YouTube videos: thumbnails are loaded by the browser from
  `i.ytimg.com`; the server asks `youtube.com/oembed` for each video's channel name, once, and
  reads the page of a video you open for its views and likes, at most once a day
  (`CHANNEL_LOOKUP=off` stops both). It sends no account and no cookie.
- Nothing else: no analytics, no fonts or scripts from elsewhere, no account.

## Development

```bash
npm install        # TypeScript, Biome and Node's types: tools only
npm run check      # lint, types, tests: the gate CI runs
npm run demo       # then look at it
```

Node runs the TypeScript sources directly, and the pages are plain ES modules in `public/`: there
is no build step. `CLAUDE.md` holds the rules an agent follows here, `MEMORY.md` and
`docs/memory/` the decisions and their reasons.

`showcase/` is the project's presentation page, in English and French. `npm run showcase` puts it
together in `_site/` and serves it at http://localhost:4330; the *Pages* workflow publishes the
same folder at https://costardrouge.github.io/metube-web/.

## License

MIT. Not affiliated with MeTube or YouTube. The font, Familjen
Grotesk, is under the SIL Open Font License, in `public/fonts/OFL.txt`.
