import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { download } from '../../scripts/bundle-audio-tools';

test('rejects corrupt audio tools without installing them', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'audio-download-'));
  const target = join(directory, 'yt-dlp');
  try {
    const result = await download('data:,corrupt', '0'.repeat(64), target, true);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('checksum');
    await expect(readFile(target)).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
