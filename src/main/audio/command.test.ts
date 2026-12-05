import { expect, test } from 'vitest';
import { createCommandRunner } from './command';

test('passes the configured runtime environment to the audio executable', async () => {
  const runner = createCommandRunner(process.execPath, { ELECTRON_RUN_AS_NODE: '1' });
  expect(
    await runner.execute(
      ['-e', 'process.stdout.write(process.env.ELECTRON_RUN_AS_NODE ?? "")'],
      1000,
    ),
  ).toEqual({ ok: true, value: '1' });
});

test('executes without a shell and returns polished failures for missing tools, blocked sources and timeouts', async () => {
  const runner = createCommandRunner(process.execPath);
  expect(
    await runner.execute(['-e', 'process.stdout.write(process.argv[1])', '$(echo unsafe)'], 1000),
  ).toEqual({ ok: true, value: '$(echo unsafe)' });
  const blocked = await runner.execute(
    ['-e', 'process.stderr.write("ERROR: Private video"); process.exit(1)'],
    1000,
  );
  expect(blocked).toMatchObject({
    ok: false,
    error: {
      code: 'unavailable',
    },
  });
  if (!blocked.ok) expect(blocked.error.message).toContain('private');
  expect(await runner.execute(['-e', 'setTimeout(() => {}, 10000)'], 20)).toMatchObject({
    ok: false,
    error: { code: 'network' },
  });
  expect(await createCommandRunner('/missing/yt-dlp').execute([], 1000)).toMatchObject({
    ok: false,
    error: { code: 'tools' },
  });
});

test('cancels an individual source resolution without waiting for its timeout', async () => {
  const abort = new AbortController();
  const runner = createCommandRunner(process.execPath);
  const pending = runner.execute(['-e', 'setTimeout(() => {}, 10000)'], 500, abort.signal);
  abort.abort();
  expect(await pending).toMatchObject({ ok: false, error: { code: 'cancelled' } });
});

test('streams complete output lines while preserving chunk boundaries and the final line', async () => {
  const lines: string[] = [];
  const runner = createCommandRunner(process.execPath);
  const result = await runner.execute(
    [
      '-e',
      'process.stdout.write("first\\nsec"); setTimeout(() => process.stdout.write("ond"), 10)',
    ],
    1000,
    undefined,
    (line) => {
      lines.push(line);
    },
  );
  expect(result.ok).toBe(true);
  expect(lines).toEqual(['first', 'second']);
});
