import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import type { AudioResult } from '../../shared/audio';
import { audioFailure } from '../../shared/audio-failure';
import { terminateProcess } from './terminate-process';

function commandFailure(stderr: string): AudioResult<string> {
  if (/ffmpeg|ffprobe|unrecognized arguments|no such option/i.test(stderr))
    return audioFailure(
      'tools',
      'Audio tools could not process this source. Update Auto Digger, or update yt-dlp and FFmpeg if running from source.',
    );
  if (
    /private|removed|unavailable|not available|age.?restrict|sign in|copyright|members.only/i.test(
      stderr,
    )
  )
    return audioFailure(
      'unavailable',
      'This video is private, restricted or no longer available. Try another source for this record.',
    );
  return audioFailure(
    'network',
    'YouTube could not deliver this audio. Check your connection and try again. If it keeps happening, check for an Auto Digger update.',
  );
}

export function createCommandRunner(executable = 'yt-dlp', environment: NodeJS.ProcessEnv = {}) {
  const active = new Set<ChildProcess>();
  return {
    cancelAll() {
      active.forEach((child) => {
        terminateProcess(child);
      });
    },
    execute(
      args: string[],
      timeout: number,
      signal?: AbortSignal,
      onLine?: (line: string) => void,
    ): Promise<AudioResult<string>> {
      if (signal?.aborted)
        return Promise.resolve(audioFailure('cancelled', 'This operation was cancelled.'));
      return new Promise((resolve) => {
        const child = spawn(executable, args, {
          env: { ...process.env, ...environment },
          shell: false,
          windowsHide: true,
          detached: process.platform !== 'win32',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        active.add(child);
        const abort = () => {
          terminateProcess(child);
        };
        signal?.addEventListener('abort', abort, { once: true });
        let stdout = '';
        let pendingLine = '';
        let stderr = '';
        let expired = false;
        const timer = setTimeout(() => {
          expired = true;
          terminateProcess(child);
        }, timeout);
        child.stdout.on('data', (data: Buffer) => {
          if (stdout.length + data.length > 4_000_000) {
            expired = true;
            terminateProcess(child);
          } else {
            const chunk = data.toString();
            stdout += chunk;
            if (onLine) {
              const lines = (pendingLine + chunk).split(/\r?\n/);
              pendingLine = lines.pop() ?? '';
              lines.forEach(onLine);
            }
          }
        });
        child.stderr.on('data', (data: Buffer) => {
          stderr = (stderr + data.toString()).slice(-16000);
        });
        child.once('error', () => {
          clearTimeout(timer);
          active.delete(child);
          signal?.removeEventListener('abort', abort);
          resolve(
            audioFailure(
              'tools',
              'Audio tools could not start. Reinstall Auto Digger, or install yt-dlp and FFmpeg if running from source.',
            ),
          );
        });
        child.once('close', (code) => {
          if (pendingLine) onLine?.(pendingLine);
          clearTimeout(timer);
          active.delete(child);
          signal?.removeEventListener('abort', abort);
          if (signal?.aborted) resolve(audioFailure('cancelled', 'This operation was cancelled.'));
          else if (expired)
            resolve(
              audioFailure(
                'network',
                'This download took too long. Check your connection and try again.',
              ),
            );
          else if (code === 0) resolve({ ok: true, value: stdout });
          else resolve(commandFailure(stderr));
        });
      });
    },
  };
}
