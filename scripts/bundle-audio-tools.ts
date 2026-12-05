import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Arch } from 'electron-builder';
import type { AfterPackContext } from 'electron-builder';

const ytDlpVersion = '2026.11.23';
const ffmpegRelease = 'b6.1.1';
const ytDlpRelease = `https://github.com/yt-dlp/yt-dlp/releases/download/${ytDlpVersion}`;
const ytDlpSource = `https://raw.githubusercontent.com/yt-dlp/yt-dlp/${ytDlpVersion}`;
const ffmpegAssets = `https://github.com/eugeneware/ffmpeg-static/releases/download/${ffmpegRelease}`;

const targets = {
  'linux-x64': {
    ytDlp: 'yt-dlp_linux',
    ytDlpHash: '249ddb058234276bc449b9cd9492aad9f133bda5923c61a9e39983ae114ef17d',
    ffmpegHash: 'e7e7fb30477f717e6f55f9180a70386c62677ef8a4d4d1a5d948f4098aa3eb99',
    ffprobeHash: '4f231a1960d83e403d08f7971e271707bec278a9ae18e21b8b5b03186668450d',
    licenseHash: '8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903',
    readmeHash: '72f4b1b06d419d22ace6e7cc75f06826f90737345aa0b1736158929f4aacc537',
  },
  'win32-x64': {
    ytDlp: 'yt-dlp.exe',
    ytDlpHash: '622ed48023cac1daa52a3bf3a6ac38f03514de214b5f0fa069389fd0f6d17e5c',
    ffmpegHash: '04e1307997530f9cf2fe35cba2ca7e8875ca91da02f89d6c7243df819c94ad00',
    ffprobeHash: '3a7e2dc003dc2cd1472827e4c7c4f056ae1ae0ae7c5bbc580c99b49827351ba4',
    licenseHash: '8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903',
    readmeHash: 'a636a7183c58006351acbaf35303c0ed85c6e1320fd4e80de453ba6157de6311',
  },
  'darwin-arm64': {
    ytDlp: 'yt-dlp_macos',
    ytDlpHash: '57654854886d0398a798895aadf5173e2749fbb5e249b9f3728022ab376e11fb',
    ffmpegHash: 'a90e3db6a3fd35f6074b013f948b1aa45b31c6375489d39e572bea3f18336584',
    ffprobeHash: 'bb2db6f5d8cef919da12fbf592119a987202a8c060a886f3cab091f9cab90b64',
    licenseHash: 'cb48bf09a11f5fb576cddb0431c8f5ed0a60157a9ec942adffc13907cbe083f2',
    readmeHash: '05ba4b92c96605434b1aaae3eedf5a2c280c9607bf78ffca9a5b536d9af2dc6a',
  },
  'darwin-x64': {
    ytDlp: 'yt-dlp_macos',
    ytDlpHash: '57654854886d0398a798895aadf5173e2749fbb5e249b9f3728022ab376e11fb',
    ffmpegHash: 'ebdddc936f61e14049a2d4b549a412b8a40deeff6540e58a9f2a2da9e6b18894',
    ffprobeHash: 'fa3add0ce901f7241abe0dfc0155d958fc834aca3f8ce61f87cc712ae669c1e0',
    licenseHash: '2e1d16c72fd74e12063776371da757322f8b77589386532f4fd8634bde7de1af',
    readmeHash: 'e88a0325f8e5b75210355e37341824f074d3cd82def2125be54c914b62848a36',
  },
};

async function download(url: string, checksum: string, destination: string, executable = false) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok)
    throw new Error(`Audio tool download failed (${String(response.status)}): ${url}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(data).digest('hex') !== checksum)
    throw new Error(`Audio tool checksum mismatch: ${url}`);
  await writeFile(destination, data, { mode: executable ? 0o755 : 0o644 });
}

export default async function bundleAudioTools(context: AfterPackContext) {
  const target = `${context.electronPlatformName}-${Arch[context.arch]}`;
  const assets = Object.entries(targets).find(([name]) => name === target)?.[1];
  if (!assets) throw new Error(`No bundled audio tools for ${target}`);

  const directory = join(context.packager.getResourcesDir(context.appOutDir), 'audio-tools');
  const extension = context.electronPlatformName === 'win32' ? '.exe' : '';
  await mkdir(directory, { recursive: true });
  await Promise.all([
    download(
      `${ytDlpRelease}/${assets.ytDlp}`,
      assets.ytDlpHash,
      join(directory, `yt-dlp${extension}`),
      true,
    ),
    download(
      `${ffmpegAssets}/ffmpeg-${target}`,
      assets.ffmpegHash,
      join(directory, `ffmpeg${extension}`),
      true,
    ),
    download(
      `${ffmpegAssets}/ffprobe-${target}`,
      assets.ffprobeHash,
      join(directory, `ffprobe${extension}`),
      true,
    ),
    download(
      `${ffmpegAssets}/${target}.LICENSE`,
      assets.licenseHash,
      join(directory, 'ffmpeg.LICENSE'),
    ),
    download(
      `${ffmpegAssets}/${target}.README`,
      assets.readmeHash,
      join(directory, 'ffmpeg.README'),
    ),
    download(
      `${ytDlpSource}/LICENSE`,
      '7e12e5df4bae12cb21581ba157ced20e1986a0508dd10d0e8a4ab9a4cf94e85c',
      join(directory, 'yt-dlp.LICENSE'),
    ),
    download(
      `${ytDlpSource}/THIRD_PARTY_LICENSES.txt`,
      '510233b06ab5222b087d3384ac82ee3f369fde9991fb71e08175d88b72383584',
      join(directory, 'yt-dlp.THIRD_PARTY_LICENSES.txt'),
    ),
  ]);
}
