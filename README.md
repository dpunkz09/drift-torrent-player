![Drift — Torrent video player for magnet links](docs/drift.png)

# Drift

**Stream a video, save it in the background, and come back to the same scene.** Drift is a Next.js player that runs on your computer. Start with a magnet link or a title search. When you return to a downloaded video, Drift plays the file from disk and remembers where you stopped.

[Quick start](#quick-start) · [Try the demo](#try-the-demo) · [Features](#features) · [Configuration](#configuration) · [Technical reference](docs/REFERENCE.md)

## Quick start

Install **Node.js 22.14 or later** with npm. Node.js 24 is recommended. Extract the project, open a terminal in the folder containing `package.json`, and run

```sh
npm ci
npm run dev
```

Open [Drift](http://127.0.0.1:3000) in your browser. If the port is busy, use the address printed in the terminal. Keep the terminal open while watching or downloading.

## Try the demo

The project includes [Afterglow](public/Afterglow.mp4), a 24-second film set at a mountain lookout. You can try the full playback and download flow without a public torrent.

1. **Stream.** On the home page, choose **Video files → Afterglow.mp4**. This starts a real transfer between two BitTorrent peers on your computer. The muted preview on the home page plays the bundled file directly.
2. **Save.** Pause at about 0:10 and select **Download**. Close the player tab. Drift keeps saving the video while the server runs.
3. **Continue.** Open [Downloads](http://127.0.0.1:3000/downloads), choose **Completed → Play**, and pick up at 0:10. Select **Start over** to replay the opening.

## Features

| What you want to do | How Drift handles it |
| --- | --- |
| Find a title | Search API Bay, sort by seeders, size or date, and open a dedicated watch page with a poster and synopsis when available. |
| Watch a particular episode | Choose a file inside a multi-video torrent. Drift remembers each file’s position separately. |
| Keep watching while a file saves | Download the current video or another episode. Switch titles or close the browser without interrupting the queue. |
| Manage transfers | See progress, speed and estimated time remaining. Pause, resume, cancel or retry from **Downloads**. After a server restart, unfinished transfers resume unless you paused them. |
| Watch again offline | A **Saved on device** label confirms that the player is reading from disk. Open **Downloads** directly when the catalog is offline. |
| Adjust playback | Load a local WebVTT subtitle file, choose a speed, enter fullscreen or use picture-in-picture where supported. |

### How Drift chooses the video

A watch link such as `/watch/<id>` identifies an API Bay listing. Drift matches the torrent’s info hash and file index against completed downloads before connecting to peers. An episode link takes priority. Otherwise, Drift prefers the most recently watched unfinished local video, then the largest local video. You can open **Video files** to choose a different one.

The same browser remembers up to 100 playback positions across streaming, watch pages and downloaded copies. Finishing a video clears its position. Use **Settings → Clear playback positions** to forget them all. History has its own setting.

## Configuration

Copy `.env.example` to `.env.local` for custom settings. Restart Drift after making changes.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Set a different local port, for example `4100`. |
| `DRIFT_DOWNLOAD_DIR` | `Downloads/Drift` in your home folder | Use an absolute path such as `D:/Videos/Drift` for the queue and saved files. |
| `SITE_URL` | Local origin | Configure canonical URLs, social cards and indexing before a production build. |

Keep the same browser address to retain your playback positions. A new hostname or port uses separate browser storage.

## Under the hood

**Next.js and React** render the player, guide, downloads and watch pages. **WebTorrent** runs in a persistent Node.js process. It supplies video pieces to the player through HTTP byte ranges. Completed videos use the same seeking controls and read directly from local storage. The download queue keeps partial files on disk so a restart can continue from the last saved byte.

Watch pages generate title, description, poster, canonical URL and structured data from the listing. The private Downloads page and media APIs are excluded from indexing.

### Test and run a production build

```sh
npm test
npm run typecheck
npm run build
npm start
```

The automated tests use local media, loopback peers and simulated catalog responses. Run one Drift server per download folder. The destination must support hard links and have room for the saved video and its temporary cache.

## Playback and privacy

- **Browser support.** H.264 video with AAC audio in MP4 is a good starting point. Drift preserves the original file. For unsupported codecs, open the saved video in VLC.
- **Network access.** Search and watch-page details use API Bay. Completed downloads play without internet access while Drift is running. Streaming and active downloads may share your IP address and pieces with other peers.
- **Local access.** Drift binds to the loopback interface. Its queue is shared across browsers on the same server. Keep it private and use content you have permission to download and share.

Visit the [player guide](http://127.0.0.1:3000/guide) for controls and troubleshooting. The [technical reference](docs/REFERENCE.md) covers API routes, storage, watch metadata and the project structure.
