<div align="center">
  <img src="build/icon.png" alt="AI ClipStudio" width="96" />

# AI ClipStudio

**AI video clipper and media downloader for YouTube and 2000+ sites.**

Built with Electron, React, TypeScript, `yt-dlp`, and FFmpeg.

![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue)
![License](https://img.shields.io/badge/license-GPL--3.0--or--later-green)
![Version](https://img.shields.io/badge/version-1.0.0-blueviolet)

</div>

---

## Overview

**AI ClipStudio** is a desktop application for downloading videos and turning them into ready-to-share clips in one place. Paste a link, browse directly in the built-in browser, pick exact quality and codecs, and trim or reframe downloaded videos into vertical, square, or widescreen formats without leaving the app.

---

## Key Features

### Built-in Video Clipper
- **Multi-segment timeline editing:** Add multiple cut ranges on an interactive scrub timeline and trim individually or merge segments together.
- **Aspect ratio & social presets:** Export in `Original` (fast copy), `9:16` (Reels / Shorts), `16:9` (YouTube), `1:1` (Square), `4:5` (Portrait), `4:3` (Classic), or `21:9` (Cinema).
- **Framing modes & auto-focus:** Switch between `Smart Crop`, `Blur BG`, and `Black Bars`, adjust focus position and zoom, run auto-focus analysis, and toggle safe-zone guides.
- **Subtitles & audio polish:** Burn in external `.srt` / `.vtt` subtitles with customizable font size and position (`top`, `middle`, `bottom`), plus optional audio normalization.

### Media Downloader & Built-in Explore Browser
- **2000+ supported sites:** Powered by `yt-dlp` with automatic runtime setup and health checks for `yt-dlp`, `ffmpeg` / `ffprobe`, `aria2c`, and `deno`.
- **Full format & quality control:** Inspect available resolutions (up to `4K` / `8K`), HDR streams, codecs (`AV1`, `VP9`, `H.264`), audio tracks (`AAC`, `Opus`, DRC loudness leveling), and output containers (`MP4`, `MKV`, `WebM`).
- **Built-in Explore browser:** Browse sites directly inside the app with per-site sign-in sessions and an integrated ad shield.
- **Smart download options:** Partial time-range (`Part`) downloads, SponsorBlock segment removal, chapter & metadata embedding, and sidecar or embedded subtitles.
- **Queue Manager & Profiles:** Parallel queue with pause/resume, priority pulling, clipboard URL detection, quick downloads, and customizable download profiles (`best-quality`, `best-2160`, `hd-1080`, `balanced`, `small-file`, plus custom profiles).

---

## Getting Started (Development)

### Prerequisites
- **Node.js**
- **Bun** (`bun@1.4.2` recommended)

### Install & Run

```bash
# Install dependencies
bun install

# Bootstrap local workspace packages & environment
bun run bootstrap

# Launch Electron app in development mode
bun run dev
```

To preview the renderer UI in a browser using mock IPC data:

```bash
bun run dev:mock
```

---

## Building & Packaging

```bash
# Typecheck + build Electron main, preload, and renderer bundles
bun run build

# Build Windows NSIS Setup (.exe) and Portable (.exe)
bun run dist:win

# Build for macOS or Linux
bun run dist:mac
bun run dist:linux
```

Windows build outputs are written to `dist/`:
- `dist/AI ClipStudio-win-x64-Setup.exe`
- `dist/AI ClipStudio-win-x64-Portable.exe`

---

## Testing & Quality Checks

```bash
# Run formatter, linter, typecheck, and tests
bun run check

# Run unit / renderer tests with Vitest
bun run test
```

---

## Tech Stack

- **Desktop & Build:** Electron 45, `electron-vite`, `electron-builder`
- **Frontend:** React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Zustand, TanStack Table / Virtual, i18next
- **Media Engine:** `yt-dlp` (`yt-dlp-bridge`), FFmpeg / FFprobe, `aria2c`, Zod validation

---

## Project Structure

```text
.
├── src/
│   ├── main/        # Electron main process, download/queue/probe services, IPC handlers
│   ├── preload/     # Typed preload bridge
│   ├── renderer/    # React UI, Wizard, Explore browser, Queue Manager & Media Clipper
│   └── shared/      # Shared Zod schemas, constants, i18n locales, path helpers
├── packages/        # Workspace packages (yt-dlp-bridge, ytdlp-errors, etc.)
├── build/           # App icons and installer assets
├── scripts/         # Build, verification, and tooling scripts
└── tests/           # Unit, integration, renderer, and E2E test suites
```

---

## Author & License

- **Author:** Ganesh Kumar
- **License:** GPL-3.0-or-later
