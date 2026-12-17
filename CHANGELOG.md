# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.2] - 2026-12-16

### Changed

- Rewrote and tightened `README.md` documentation.

## [1.0.1] - 2026-12-16

### Changed

- Updated README preview image and links to absolute GitHub URLs so they render reliably on npmjs.com.
- Upgraded GitHub Actions (`actions/checkout` and `actions/setup-node`) to `v7`.

## [1.0.0] - 2026-12-16

### Added

- Dual ESM and CommonJS package builds with TypeScript declarations (`.d.ts` and `.d.cts`).
- Named export `getTimeline` alongside the default export, plus exported TypeScript types and `YouTubeTimelineError`.
- Support for `'highest'` quality tier (320x180 HD storyboards when available).
- Support for all YouTube URL formats (`watch`, `youtu.be`, `shorts`, `embed`, `live`, `music`, `m.youtube.com`) as well as raw 11-character video IDs.
- Optional `TimelineOptions` parameter supporting `format` (`'jpeg' | 'png' | 'webp'`), `imageQuality`, `dataUri`, `signal` (`AbortSignal`), and custom `fetch`.
- Offline unit test suite (Vitest) and opt-in live YouTube integration test suite.
- Local runnable demo (`npm run demo`) generating an interactive HTML preview of all quality tiers.
- GitHub Actions CI and publish workflows.

### Changed

- Removed `ytdl-core`, `axios`, and `merge-base64` (and Jimp); now uses native Node.js `fetch` (Node >= 20.9) with Innertube API fallback and `sharp` as the sole runtime dependency.
- Deduplicated storyboard sprite sheet downloads so each sheet is fetched only once per timeline.
- Replaced deprecated `tslint` and Jest 27 with ESLint 9, Prettier 3, TypeScript 5, `tsup`, and Vitest.
- Fixed repository metadata and added MIT license.

### Fixed

- Fixed hardcoded `5x5` grid dimensions that broke `'low'` and `'medium'` (10x10) and `'highest'` (3x3) storyboard tiers.
- Fixed row coordinate calculation (`Math.floor(thumbnailIndex / columns)` instead of dividing by `rows`).
- Fixed handling of Level 0 single-sheet storyboards (`default.jpg`) without a `$M` placeholder.
- Fixed crashes when a video exposes fewer storyboard levels than requested or has partial final storyboard sheets.

## [0.0.1] - 2022-02-07

### Added

- Initial release of `youtube-timeline`.
