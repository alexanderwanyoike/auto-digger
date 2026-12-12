import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

export async function audioCodec(directory: string, file: string) {
  const { stdout } = await promisify(execFile)(
    join(directory, 'ffprobe'),
    [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name',
      '-of',
      'default=noprint_wrappers=1',
      file,
    ],
    { env: { PATH: '' }, timeout: 10_000 },
  );
  return stdout.trim();
}
