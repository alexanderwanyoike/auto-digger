# Releases

Feature branches start from `dev` and target `dev`. Use merge commits. Promote completed work through a `dev` to `main` release PR.

Before promoting a release, run `yarn verify`, `xvfb-run --auto-servernum yarn test:electron` and `xvfb-run --auto-servernum yarn package:test` on the combined code. Check a real Discogs account, download/playback flow and an MCP session with your client before publishing.

## Installers

`yarn package:make` builds an installer for the current platform. Use `--linux --x64`, `--win --x64`, `--mac --arm64` or `--mac --x64` on a compatible build host. `yarn package:dir` creates an unpacked app. Outputs are in `release/`.

The Desktop installers workflow builds Windows x64 NSIS, Apple silicon and Intel DMGs, and a Linux x64 AppImage. PR runs provide downloadable artifacts for testing. CI installs the Windows executable, mounts and checks both DMGs, and opens the extracted AppImage with a real MCP client. It checks the app, renderer, preload, MCP entry, standalone extension helper, icon and licence files in each payload. Windows and macOS interactive playback still need testing on those systems.

Windows builds are unsigned. macOS builds are ad-hoc signed and not notarized. These preview installers may trigger operating-system checks. Signing with a publisher certificate and notarization need separate release credentials.

Desktop installers bundle yt-dlp, FFmpeg and FFprobe for their target architecture. The installed app uses the included Electron runtime for yt-dlp's JavaScript execution. Development builds still use system tools. MCP uses the included runtime or Claude Desktop's bundled runtime. Keep the app open with research access enabled.

### Build the audio tools

Packaging verifies the pinned yt-dlp downloads and builds FFmpeg and FFprobe from SHA-256-verified FFmpeg 8.1.2 and LAME 3.100 archives. The build needs Bash, curl, tar, Perl, shasum and GNU make.

- Linux x64: install GCC and NASM.
- macOS: install Xcode Command Line Tools. For Intel builds, install NASM with Homebrew. The script can target Intel on Apple silicon.
- Windows x64: on Ubuntu x64, install `gcc-mingw-w64-x86-64` and `nasm`. Run `bash scripts/build-ffmpeg.sh win32-x64`. Copy `release/ffmpeg/win32-x64` to the same path in your Windows checkout of the same commit. In Git Bash, run `sha256sum --check SHA256SUMS` inside that directory before packaging. CI transfers the build between runners for you.

Linux and macOS packaging runs `scripts/build-ffmpeg.sh` automatically. Repeat builds reuse `release/ffmpeg/<target>` if the script and file hashes still match. Remove that target directory to rebuild after a compiler change.

## Draft and publication

The version in `package.json` must match an annotated `vX.Y.Z` tag on a commit reachable from `main`. After the release PR is merged and publication is approved, create and push that tag. The workflow rejects mismatched versions, lightweight tags and commits outside `main`.

All four builds must pass before CI assembles the installers and `SHA256SUMS`. A tag run creates a draft GitHub release. It does not publish the draft or replace an existing release. Download the artifacts, verify the checksums and complete platform testing before publishing.

## Site

Pages deploys from `main`. Before a stable release exists, the site shows disabled installer controls. Once a stable release is published, CI rebuilds Pages from `main` and injects links only after validating all four installer assets and `SHA256SUMS`. A partial or malformed release fails the build, preserving the previous site.

For a local published-state preview, save the GitHub release API response and run `AUTO_DIGGER_RELEASE_JSON=/absolute/path/release.json yarn site:build`. The normal local build stays in the pending state. See [site setup](project-site.md).

## Packaging pattern and licences

The packaging follows electron-builder's native targets and the existing Muzo distribution workflow. Auto Digger uses ordinary resource files (`asar: false`) so local MCP clients can run its helper with the included executable in Node mode. The exported Claude extension bundles its helper and dependencies separately. Runtime dependencies and their licences remain alongside the compiled app. Font licences are included explicitly.

References: [electron-vite distribution](https://electron-vite.org/guide/distribution), [electron-builder configuration](https://www.electron.build/configuration/) and [Vite HTML transforms](https://vite.dev/guide/api-plugin#transformindexhtml). The project uses MIT; preserve bundled third-party licences.

Audio tools retain their own licences. The binaries are separate executables, not linked into Auto Digger. The installer includes yt-dlp's licence and third-party notices. See [yt-dlp source and build instructions](https://github.com/yt-dlp/yt-dlp/tree/2026.11.23). The installed `audio-tools/source` directory contains both unmodified FFmpeg and LAME archives, their licences, the build script and offline rebuild instructions. FFmpeg statically links the LAME MP3 encoder. The build does not enable GPL components.

## Update assets

Publish the matching `latest.yml`, `latest-linux.yml` and Windows `.exe.blockmap` alongside the four installers. The workflow requires all seven files and includes them in `SHA256SUMS`. Keep metadata and installers from the same build. macOS remains a manual DMG update while builds use ad-hoc signing.
