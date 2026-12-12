import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Arch } from 'electron-builder';
import type { AfterPackContext } from 'electron-builder';
import type { Result } from '../src/shared/result';

const ytDlpVersion = '2026.11.23';
const ytDlpRelease = `https://github.com/yt-dlp/yt-dlp/releases/download/${ytDlpVersion}`;
const ytDlpSource = `https://raw.githubusercontent.com/yt-dlp/yt-dlp/${ytDlpVersion}`;

const targets = {
  'linux-x64': {
    ytDlp: 'yt-dlp_linux',
    ytDlpHash: '249ddb058234276bc449b9cd9492aad9f133bda5923c61a9e39983ae114ef17d',
  },
  'win32-x64': {
    ytDlp: 'yt-dlp.exe',
    ytDlpHash: '622ed48023cac1daa52a3bf3a6ac38f03514de214b5f0fa069389fd0f6d17e5c',
  },
  'darwin-arm64': {
    ytDlp: 'yt-dlp_macos',
    ytDlpHash: '57654854886d0398a798895aadf5173e2749fbb5e249b9f3728022ab376e11fb',
  },
  'darwin-x64': {
    ytDlp: 'yt-dlp_macos',
    ytDlpHash: '57654854886d0398a798895aadf5173e2749fbb5e249b9f3728022ab376e11fb',
  },
};

export async function download(
  url: string,
  checksum: string,
  destination: string,
  executable = false,
): Promise<Result<undefined, string>> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok)
      return {
        ok: false,
        error: `Audio tool download failed (${String(response.status)}): ${url}`,
      };
    const data = Buffer.from(await response.arrayBuffer());
    if (createHash('sha256').update(data).digest('hex') !== checksum)
      return { ok: false, error: `Audio tool checksum mismatch: ${url}` };
    await writeFile(destination, data, { mode: executable ? 0o755 : 0o644 });
    return { ok: true, value: undefined };
  } catch (error) {
    return { ok: false, error: `Could not install ${url}: ${String(error)}` };
  }
}

export default async function bundleAudioTools(context: AfterPackContext) {
  const target = `${context.electronPlatformName}-${Arch[context.arch]}`;
  const assets = Object.entries(targets).find(([name]) => name === target)?.[1];
  if (!assets) throw new Error(`No bundled audio tools for ${target}`);

  const directory = join(context.packager.getResourcesDir(context.appOutDir), 'audio-tools');
  const extension = context.electronPlatformName === 'win32' ? '.exe' : '';
  const build = join('release', 'ffmpeg', target);
  if (process.platform !== 'win32') {
    execFileSync('bash', ['scripts/build-ffmpeg.sh', target], { stdio: 'inherit' });
  }
  await mkdir(directory, { recursive: true });
  await Promise.all([
    ...['ffmpeg', 'ffprobe'].map((name) =>
      copyFile(join(build, name + extension), join(directory, name + extension)),
    ),
    cp(join(build, 'source'), join(directory, 'source'), { recursive: true }),
  ]);
  const downloads = await Promise.all([
    download(
      `${ytDlpRelease}/${assets.ytDlp}`,
      assets.ytDlpHash,
      join(directory, `yt-dlp${extension}`),
      true,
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
  const failed = downloads.find((result) => !result.ok);
  if (failed) throw new Error(failed.error);
}
