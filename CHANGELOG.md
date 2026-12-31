# Changelog

What each release of MeTube Web brings to the people who use it, newest first.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
the versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Each release carries a codename: a word of the projection booth, in French,
in alphabetical order.

## [Unreleased]

### Added

- My videos, or everyone's: when several people share the same MeTube, a switch above
  the lists shows one's own videos or all of them, and sorts the channels too. A video
  belongs to whoever pasted its link; the menu of any video adds it to one's own or
  removes it from them. The search, the favourites and what to resume look everywhere.
- The settings button shows the initial of the person signed in, and its menu the account.
- `MAIN_PROFILE`, for whoever runs the server: the person the videos already there belong
  to. Without it, they show under Everyone.
- The lists on the left fold away with a button just before the search, and
  unfold the same way. The choice is remembered, apart for the library and for the page of
  a video, where they are folded at first.

### Changed

- The whole header stays while a video is watched: logo, search, Add, theme and
  language. A search made there opens its results, and the video goes on in its
  corner. The way back is a button that names the list the video was opened
  from; the logo leads to the whole library.
- The page of a video follows the theme chosen, light or dark, instead of being
  always dark.

## [0.2.0] - 2026-12-24 — Bobine

### Added

- Repeat, for music: a button under the video (or `R`) plays it again and again
  until it is switched off. Once played to the end it counts as watched.
- Favourites: the heart under the video (or `H`), or a card's menu. They have
  their own list, and each person has their own.
- A video goes on while you browse: back in the library, it moves to a corner of
  the page (a bar at the bottom on a phone), with pause, repeat and close. Its
  picture or its title takes you back to it without a cut, and so does "back to
  tab" in the browser's picture in picture window.
- On a touch screen, pull the video down with a finger to send it to its corner,
  paused or not. Let go too early and it goes back to its place.
- In Chrome and the browsers built on it, on a computer, a video that plays can
  float above the other windows by itself when you change tab. The browser asks
  first.
- It opens without a network: the library as it was last read, with its pictures,
  says it is offline and catches up by itself. Videos still need the connection;
  one that is cut offers to go on from where it stopped.
- "Install the app" in the ⋯ menu, where the browser allows it, and how to do it
  on an iPhone.
- A link to the project on GitHub, in the ⋯ menu.
- A red arrow after a video's title opens the original page, on YouTube or
  wherever it comes from.
- The channel's name, under the title, lists its videos in your library while
  the one you watch goes on in its corner. The small red arrow beside it opens
  the channel on YouTube.
- How many times a video was viewed and liked on YouTube, at the end of the
  channel's line. Read when you open the video, at most once a day; hover a
  figure for the exact number. A hidden or unknown figure is left out.

### Changed

- A new look, "Cyanotype": a picture turns blue up to the minute where you
  stopped and stays in colour where there is something left to see. A download's
  colours arrive as it comes in. Watched favourites keep their colours.
- The library is one wall of pictures instead of a row per channel: what you
  started, what is downloading, what is new, then what you have watched, with
  the room it takes. The channels stay on the side, now with how many videos
  are left to watch in each.
- Going back from a video returns to the same list, at the same place.
- A new icon. An app already installed on a home screen may keep the old one
  until it is installed again.
- Speed, picture in picture and the actions menu moved from the top of the page
  to right under the video.

### Fixed

- The app's icon on an iPhone's home screen, which a sign-in gate used to hide.
  Remove the old one and add the page again to get it.
- Installing the page on a phone's or a computer's home screen works behind a
  sign-in gate such as Cloudflare Access: the browser now sends its session
  when it reads the app's name and icons.

## [0.1.0] - 2026-12-22 — Amorce

The first version: a watching room for a self-hosted MeTube, in the browser.

### Added

- The library: what MeTube downloaded, by channel, with what to resume, what
  is downloading (speed and time left, live) and what was never started. The
  page opens on the video left unfinished last.
- Search by title or channel, lists per channel, and the channels sorted by
  date, name or number of videos.
- The player: resumes where the video stopped, on whichever device it is
  opened; subtitles when MeTube has them; speed, picture in picture, full
  screen, the system's media keys, and a keyboard shortcut for each.
- At the end of a video: keep it, watch it again, delete it from MeTube, or
  play the next one.
- Add a video or a playlist by pasting its link; `/?add=<link>` opens the same
  sheet from a share sheet or a shortcut.
- Mark as watched or unwatched, download the file, open the original page,
  delete after a confirmation.
- English and French, light and dark, the whole page reachable from the
  keyboard, installable on a phone's home screen.
- A demo library (`METUBE_URL=demo`) to try it without a MeTube.
