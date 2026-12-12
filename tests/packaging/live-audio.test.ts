import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { _electron as electron } from '@playwright/test';
import { expect, test } from 'vitest';
import { loadedRelease } from '../discogs-fixtures';

test.skipIf(process.platform !== 'linux' || process.env.AUTO_DIGGER_LIVE_AUDIO !== '1')(
  'downloads a public YouTube clip through a fresh packaged app without system audio tools',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'auto-digger-live-'));
    const bundle = resolve('release/linux-unpacked');
    const url = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
    try {
      const desktop = await electron.launch({
        executablePath: join(bundle, 'auto-digger'),
        args: [`--user-data-dir=${join(root, 'profile')}`],
        env: {
          HOME: root,
          XDG_CONFIG_HOME: join(root, 'config'),
          XDG_DATA_HOME: join(root, 'data'),
          DISPLAY: process.env.DISPLAY ?? '',
          XAUTHORITY: process.env.XAUTHORITY ?? '',
          PATH: '',
        },
      });
      try {
        const page = await desktop.firstWindow();
        await page.getByRole('heading', { name: 'Explore', exact: true }).waitFor();
        const music = await desktop.evaluate(({ app }) => app.getPath('music'));
        expect(music).toBe(join(root, 'Music'));
        const result = await page.evaluate(
          (release) => window.audioLibrary?.download({ release, videoIndex: 0 }),
          { ...loadedRelease, videos: [{ title: 'Me at the zoo', url }] },
        );
        if (!result?.ok) throw new Error(result?.error.message ?? 'Audio bridge unavailable');
        expect(result.value.videoId).toBe('jNQXAC9IVRw');
        const files = await readdir(music, { recursive: true });
        const track = files.find((file) => basename(file) === result.value.filename);
        if (!track) throw new Error('Downloaded track missing from the music folder');
        const { stdout } = await promisify(execFile)(
          join(bundle, 'resources/audio-tools/ffprobe'),
          [
            '-v',
            'error',
            '-show_entries',
            'stream=codec_name',
            '-of',
            'default=noprint_wrappers=1',
            join(music, track),
          ],
          { env: { PATH: '' }, timeout: 10_000 },
        );
        expect(stdout.trim()).toBe('codec_name=mp3');
      } finally {
        await desktop.close();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
