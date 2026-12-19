# Drift technical reference

[Return to the project overview](../README.md)

Drift is a Next.js video player with API Bay search and direct BitTorrent magnet support. The local Node.js server uses WebTorrent to find peers and fetch the selected video. The browser makes HTTP byte-range requests, so you can seek while downloading.

## Run locally

Install Node.js 22.14 or later with npm. Node.js 24 is recommended. After extracting the project, open a terminal in the folder that contains `package.json` and run

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Use the address printed in the terminal if port 3000 was busy.

- **Preview the player** with the bundled 24-second film. It starts muted on load and plays once. Choose **Sound on** to hear it. This preview reads a local MP4 without joining a torrent.
- **Test BitTorrent offline** by opening **Video files → Afterglow.mp4** before starting another stream. Drift streams the film from a second local BitTorrent peer using a magnet and a loopback TCP connection.
- **Search by title** with **Search torrents** or the slash key. Submit a title and select a result to expand its details. Select **Watch** to open its dedicated page or **Copy magnet** to keep the link.
- **Watch a torrent** by pasting a trusted magnet link and selecting **Stream**. Drift checks completed downloads first. For a new torrent, the largest video is the default. Opening a saved History entry selects that specific file.
- **Download a video** with **Download** below the player or the download icon beside a specific file under **Video files**. You can save another video in the same torrent without switching playback. If autoplay is disabled on a watch page, choose **Download** to browse files without playing one.
- **Switch videos** through **Video files**. Use the captions button to load a local WebVTT subtitle file. For unsupported browser codecs, choose **Video files → Copy link for VLC**, then open that network URL in VLC on the same machine. Keep the browser tab open.
- **Stop playback** with the × in the upper-right corner of the player. Pausing playback keeps the torrent connected. Use **Downloads** to manage background transfers separately.

For a local production build, run `npm run build` followed by `npm start`. The server requires a persistent Node process, writable temporary storage, and peer sockets. Keep it bound to loopback. Static exports, edge runtimes, and serverless functions cannot run this architecture.

## Linux install and upgrades

For v1.7.1 copy the complete `adapters/` directory alongside the updated `package.json` and `package-lock.json`. Keep your existing environment files and download folder. With Node 24 and npm 11, run `npm ci`, `npm run build` and restart the existing Drift service. A fresh installation also works with `npm ci --ignore-scripts`.

Drift uses TCP BitTorrent peers, DHT and HTTP/UDP trackers. WebRTC-only peers are unavailable on standard Node. The local npm overrides expose platform WebRTC availability and built-in fetch, and implement the unsigned IPv4 conversion used by the bundled tracker. These small adapters are specific to the locked dependency versions. Review their interfaces before upgrading WebTorrent or bittorrent-tracker. The install policy declines optional native performance scripts and the ip-set package-manager check.

## Downloads

Open **Downloads** from the player or visit `/downloads`. You can close every browser tab, stop playback or open another torrent. Downloads continue while the computer is awake and the local Drift process is running. The page shows saved bytes, progress, speed and estimated time remaining. Up to two files download at a time. Additional selections wait in the queue.

- **Pause** keeps the unfinished file. **Resume** continues from the last saved byte. Drift automatically resumes unfinished transfers when the server starts, even before anyone opens a tab. Downloads you paused stay paused until you choose **Resume**. If you upgrade from v1.5, resume older unfinished downloads once because that version did not record whether you paused them.
- **Cancel** asks for confirmation and deletes the unfinished file. Pausing or canceling a download leaves any active playback alone.
- **Completed** lists the original videos saved on the computer running Drift. Select **Play** to watch a saved video directly on the Downloads page. You can seek, use subtitles, change playback speed and enter fullscreen. Playback reads the file from disk without reconnecting to peers. Keep Drift running while watching offline. Your browser must support the video and audio codecs. **Save a copy** copies a finished file through your browser. Removing an entry from the list keeps the video on disk. Starting the same download twice uses the existing entry.

The destination defaults to `Downloads/Drift` in your home folder. To change it, set `DRIFT_DOWNLOAD_DIR` in `.env.local` to an absolute path such as `D:/Videos/Drift` and restart Drift. The destination needs write access and support for hard links. Each folder has its own queue. Existing files stay in their original folder. A matching filename gets a numbered suffix, so Drift never overwrites an existing video.

Keep space for both the saved video and the temporary torrent cache. A private `.drift` subfolder contains queue records and partial files. Unfinished entries include the original validated magnet, which may contain private tracker information. Completing or canceling a job removes its stored magnet. Run a single Drift process per folder. The queue is shared across browsers using that local instance and has no account separation.

The player submits `POST /api/downloads` with a session ID and file index. The bundled sample uses a loopback peer. `GET /api/downloads` lists the queue and `PATCH /api/downloads` accepts an ID and one of `pause`, `resume`, `cancel` or `remove`. Use `GET /api/download?job={id}&play=1` for inline playback or `GET /api/download?job={id}` for a completed copy. Both require a completed file and work without a torrent session. The original `GET /api/download?id={session}&file={index}` streams directly from a live player session. Both file endpoints support HEAD and single byte ranges.

## Custom port

Copy `.env.example` to `.env.local` in the project root, or edit an existing `.env` or `.env.local` file. To use port 4100, add this line and restart Drift.

```dotenv
PORT=4100
```

Both `npm run dev` and `npm start` read the setting before starting Next.js. The default port is 3000. Use a free port from 1 to 65535. An existing shell environment variable takes precedence. Rebuild production pages after changing the port so their local canonical URLs match. With the example above the player opens at [http://127.0.0.1:4100](http://127.0.0.1:4100).

## Watch pages

Each **Watch** link opens `/watch/<id>` using the numeric API Bay ID. You can also enter that path directly or use **Copy link** to copy the current watch URL. A loopback URL works on another computer only if Drift is running there on the same port.

The server fetches the listing once per request for both the page and the metadata. It checks the ID and info hash, reads the release name and extracts the title, year, quality, plot and poster where available. The page uses the full release name below the overview. Poster links must be direct HTTPS images from recognized hosts. The browser loads these third-party images without a referrer. Drift supplies fallback art if the poster is missing or fails to load. The title and plot extraction are best effort because uploaders use different formats.

An invalid or missing listing returns a 404. A temporary API Bay error shows a retry link. Neither starts a torrent. With autoplay enabled, a visible watch page checks for completed files before creating a torrent session. If a new torrent connection is needed, other peers can see your IP address and receive downloaded pieces. Only open watch links for content you are authorized to share.

### Local playback and progress

The player sends the validated info hash to `POST /api/downloads` in the `lookup` field. The server recognizes equivalent hex and base32 hashes, verifies the completed queue record, checks the file type and length, then returns matching videos with their original file indexes and an opaque playback group ID. Magnet trackers, local filesystem paths and playback positions stay out of this response.

A link ending in `#file=7` requests index 7 specifically. If another episode is saved, Drift still looks for index 7. Without an explicit index, Drift prefers the last unfinished saved video, then the largest saved video. **Video files → Connect to peers for other files** opens the full torrent selection when a local copy is playing. Removing a completed entry from Downloads removes the link to that file even though the original stays on disk.

Watch pages still need API Bay to identify the listing. If it is unavailable, open `/downloads` to play completed files offline. The local server must be running.

The player uses the same playback group and file index for streaming and saved copies. It keeps up to 100 recent positions in browser local storage under `drift.positions.v1`. The entries contain opaque IDs and times in seconds. Progress is saved periodically, on pause or seek, when leaving the page and when switching files. The player restores a valid timestamp once metadata is ready. Reaching the end clears that file’s position. **Start over** seeks to the beginning and **Settings → Clear playback positions** clears the list. History is separate. A different browser, host or port has its own storage.

## Autoplay

**Settings → Autoplay videos** is on by default. Turn it off to skip the preview, choose a file in multi-video torrents and press Play manually. The choice is saved in this browser when local storage is available. The home page never starts a public torrent on load. The server can independently reconnect to peers at startup to resume pending downloads. On a watch page with autoplay off, press Play to check for a saved copy and start playback. The home page History remembers the file selected within each torrent.

Drift first tries to play the selected torrent with sound. If the browser blocks that attempt, Drift retries once with audio muted and shows **Sound on**. If automatic playback is disabled by the browser, press Play. Open **Player guide** or visit `/guide` for playback, downloads and troubleshooting.

## SEO and social previews

The player and guide have separate titles, descriptions, canonical URLs, Open Graph tags, large X cards and JSON-LD. The 1200 × 630 sharing image at `/opengraph-image` is generated from the bundled artwork. Local builds default to `noindex, nofollow` with an empty sitemap.

Valid watch pages have a canonical URL based on the numeric ID, dynamic title and description, Open Graph and X cards using the poster, and Movie or TVEpisode JSON-LD. The default sharing card is used if no acceptable image URL is found. The sitemap contains the fixed pages only. It never publishes watch history or guesses listing IDs.

If you serve the pages on a public domain, set the origin in `.env.local` for both the production build and runtime. Replace the example with your actual domain.

```dotenv
SITE_URL=https://drift.example.com
```

Use an HTTP or HTTPS origin without a path, query, fragment or credentials. Rebuild when the domain changes. In production with a public domain, `/robots.txt` advertises `/sitemap.xml`, which lists only `/` and `/guide`. Search terms, magnet links and session IDs stay out of page metadata and the sitemap. API responses and the sample video also carry an `X-Robots-Tag` header excluding them from indexing.

`SITE_URL` configures metadata only. It does not publish the app or change the local network binding. Keep the unauthenticated torrent and search APIs private. They require a local host and are unavailable on a public domain.

## Search and details

Search accepts a title, a details URL in the form `https://apibay.org/t.php?id=NUMBER`, or `id:NUMBER`. Titles search the video category. The default order is most seeders first. Use the menu to sort by newest or largest instead. Counts come from the index and may differ from the peers that can connect to your machine.

The browser calls local Next.js routes. Submitting a search sends the query to API Bay. Expanding a result or opening a watch page sends its numeric ID. Search results show descriptions as plain text. The server fetches fresh results on each request.

| Local request | API Bay request |
| --- | --- |
| `GET /api/search?q={title}` | `GET https://apibay.org/q.php?q={encodedTitle}&cat=200` |
| `GET /api/search?id={id}` or `GET /watch/{id}` | `GET https://apibay.org/t.php?id={id}` |

Both requests use the HTTP header `Referer: https://thepiratebay.org/`. API Bay access requires network connectivity from the Node.js process. If it is unavailable, a trusted magnet can still be opened directly. The sample works offline.

A result's validated `info_hash` and encoded display name form a magnet. Drift uses DHT to find peers for these trackerless magnets. Expanding a search result does not start BitTorrent traffic. Choosing **Watch** opens its watch page. Choosing **Stream** on the home page opens a pasted magnet directly.

## Compatibility and privacy

- Use BitTorrent v1 or hybrid magnets with an `xt=urn:btih:` topic. Both 40-character hexadecimal and 32-character base32 hashes are supported. V2-only magnets and .torrent file uploads are unsupported.
- Public magnet playback requires reachable peers that have the metadata and requested pieces. The server uses the DHT, peer exchange, and supported tracker hostnames from the link. It ignores web seeds, exact-source URLs, direct peer hints and IP-literal trackers. Metadata lookup times out after about two minutes.
- Playback uses the browser's media decoder. MP4 with H.264 video and AAC audio or a compatible WebM is a good starting point. Files such as MKV or AVI can be listed even if the browser cannot play them. There is no transcoding.
- Use only content you have permission to download and share. Other peers can see your network address. BitTorrent can upload downloaded pieces while playback or a background transfer is connected. Stop playback and pause or cancel active downloads to disconnect. Use trusted magnets and keep the HTTP service local. It has no user authentication.
- The local API supports up to four concurrent player sessions. Each gets a separate temporary cache under the operating system's temporary directory, named with the prefix `drift-`. Allow enough disk space for the selected video and any other files you play in the session. A browser can request the entire selected video. Stopping, changing torrents or closing the tab requests cleanup once the last background transfer releases the cache. Abandoned sessions expire after five minutes without activity. An abrupt process shutdown may leave cache folders behind.
- By default, history stays in the current tab's session storage. **Settings** lets you keep the most recent 20 selections across browser visits. This saves magnet links, which can contain private tracker information. Use **History → Clear history** to remove them.

## Controls

Focus the player before using keyboard shortcuts.

| Key | Action |
| --- | --- |
| Space or K | Play or pause |
| Left or right | Seek by ten seconds |
| Up or down | Change volume |
| M | Mute or unmute |
| F | Toggle fullscreen |
| / | Search torrents |
| ? | Open help |

## Development

```sh
npm test
npm run typecheck
npm run build
```

The tests run locally without public torrent discovery. Playback tests cover local file matching, progress recovery, switching episodes, completion, unavailable browser storage and autoplay fallback. Other checks cover SEO metadata, indexing settings, magnet parsing, file filtering, byte ranges, cancellation, API lifecycle and transfers over loopback. Background download tests verify continued transfers after player closure, queue ordering, automatic startup recovery, manual pause persistence, cancellation, local playback without peers and byte-for-byte file integrity. The search tests use representative API responses and cover empty results, invalid hashes, timeouts, rate limits and HTTP headers. A transfer test turns a simulated search result into a real magnet for a multi-file torrent, selects the second video and compares the streamed bytes with the original.

| Code | Responsibility |
| --- | --- |
| `app/page.tsx`, `app/guide/page.tsx` | Player and guide pages with structured data |
| `lib/site.mjs`, `app/robots.ts`, `app/sitemap.ts` | Canonical URLs, social metadata, schema and indexing controls |
| `app/watch/[id]/page.tsx`, `lib/watch.mjs` | API Bay detail lookup, movie information and watch metadata |
| `components/WatchDetails.tsx` | Watch title, poster, overview and copy link control |
| `scripts/next.mjs`, `lib/port.mjs` | Read and validate the port before launching Next.js |
| `components/DriftApp.tsx` | Magnet input, file selection, status polling, history and preferences |
| `lib/playback.mjs`, `lib/positions.mjs` | Saved file selection, autoplay fallback and playback position tracking |
| `components/TorrentSearch.tsx` | Search dialog, sorting, details and playback actions |
| `app/api/search/route.ts` | Loopback-only search and details route |
| `lib/apibay.mjs` | API Bay requests and response normalization |
| `components/Player.tsx` | Video element, playback controls and subtitle tracks |
| `app/api/torrent/route.ts` | Local API for starting, inspecting, streaming and deleting sessions |
| `lib/engine.mjs` | WebTorrent peers, cache management, metadata and session cleanup |
| `components/DownloadLink.tsx`, `components/DownloadManager.tsx`, `app/downloads/page.tsx` | Add videos, show progress and manage the queue |
| `instrumentation.ts`, `app/api/downloads/route.ts`, `lib/transfers.mjs` | Restore pending work on server startup and manage the local download queue |
| `pages/api/download.ts`, `lib/download-files.mjs`, `lib/download.mjs` | Persistent partial files, local playback, completed copies and safe attachment filenames |
| `lib/media.mjs` | Media types, range parsing and cancellable streaming |
| `lib/magnet.mjs` | Shared magnet validation and normalization |

The sample film, Afterglow, uses an original generated landscape, animated birds and light effects, and a synthesized soundtrack. Its MP4 and poster are bundled. No media conversion tools or external video services are required to run the project.
