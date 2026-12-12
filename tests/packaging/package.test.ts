import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from '@playwright/test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { expect, test } from 'vitest';
import metadata from '../../package.json';
import { applicationId } from '../../src/main/application-id';

test.skipIf(process.platform !== 'linux')(
  'packaged Linux app opens and serves MCP from installed files',
  { timeout: 900_000 },
  async () => {
    await promisify(execFile)('yarn', ['package:make', '--linux', '--x64'], { timeout: 780_000 });
    const extracted = await mkdtemp(join(tmpdir(), 'auto-digger-appimage-'));
    await promisify(execFile)(
      resolve(`release/AutoDigger-${metadata.version}-linux-x64.AppImage`),
      ['--appimage-extract'],
      { cwd: extracted, timeout: 30_000 },
    );
    const image = resolve(`release/AutoDigger-${metadata.version}-linux-x64.AppImage`);
    const resources = join(extracted, 'squashfs-root/resources/app');
    await Promise.all(
      [
        'out/main/index.js',
        'out/main/mcp.js',
        'out/extension/mcp.cjs',
        'out/extension/LICENSES.txt',
        'out/preload/index.cjs',
        'out/renderer/index.html',
        'resources/icons/icon.png',
        'LICENSE',
        'site/public/licenses/manrope.txt',
      ].map((file) => access(join(resources, file))),
    );
    const audioTools = join(resources, '../audio-tools');
    const cleanEnvironment = { ...process.env, PATH: '', ELECTRON_RUN_AS_NODE: '1' };
    const runTool = (name: string, args: string[]) =>
      promisify(execFile)(join(audioTools, name), args, { env: cleanEnvironment, timeout: 30_000 });
    await Promise.all(
      ['ffmpeg', 'ffprobe'].map(async (tool) => {
        const { stdout } = await runTool(tool, ['-version']);
        expect(stdout).toContain(`${tool} version 8.1.2`);
        expect(stdout).toContain('--disable-autodetect');
        expect(stdout).toContain('--disable-xlib');
        expect(stdout).not.toContain('--enable-gpl');
      }),
    );
    await Promise.all(
      [
        'ffmpeg-8.1.2.tar.gz',
        'lame-3.100.tar.gz',
        'build-ffmpeg.sh',
        'README.md',
        'ffmpeg.LICENSE',
        'lame.LICENSE',
        'lame.COPYING',
      ].map((file) => access(join(audioTools, 'source', file))),
    );
    const source = join(extracted, 'source.wav');
    const output = join(extracted, 'converted.mp3');
    const silence = Buffer.alloc(16_000);
    const header = Buffer.from(
      '52494646a43e000057415645666d74201000000001000100401f0000803e00000200100064617461803e0000',
      'hex',
    );
    await writeFile(source, Buffer.concat([header, silence]));
    const conversion = await runTool('yt-dlp', [
      '--ignore-config',
      '--no-plugin-dirs',
      '--verbose',
      '--no-js-runtimes',
      '--js-runtimes',
      `node:${join(extracted, 'squashfs-root/auto-digger')}`,
      '--enable-file-urls',
      '--ffmpeg-location',
      audioTools,
      '--extract-audio',
      '--audio-format',
      'mp3',
      '--output',
      output,
      pathToFileURL(source).href,
    ]);
    expect(conversion.stderr).toContain('JS runtimes: node-');
    const audio = await runTool('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name',
      '-of',
      'default=noprint_wrappers=1',
      output,
    ]);
    expect(audio.stdout).toContain('codec_name=mp3');
    const updateManifest = await readFile(resolve('release/latest-linux.yml'), 'utf8');
    const installer = await readFile(image);
    expect(updateManifest).toContain(`version: ${metadata.version}`);
    expect(updateManifest).toContain(createHash('sha512').update(installer).digest('base64'));
    const feed = await readFile(join(resources, '../app-update.yml'), 'utf8');
    expect(feed).toContain('provider: github');
    expect(feed).toContain('owner: alexanderwanyoike');
    expect(feed).toContain('repo: auto-digger');
    const profile = await mkdtemp(join(tmpdir(), 'auto-digger-packaged-'));
    const client = new Client({ name: 'auto-digger-package-check', version: '1.0.0' });
    const desktop = await electron.launch({
      executablePath: image,
      args: [`--user-data-dir=${profile}`],
      env: {
        APPIMAGE_EXTRACT_AND_RUN: '1',
        XDG_DATA_HOME: join(profile, 'data'),
        ...Object.fromEntries(
          Object.entries(process.env).filter(
            (entry): entry is [string, string] =>
              typeof entry[1] === 'string' && entry[0] !== 'ELECTRON_RUN_AS_NODE',
          ),
        ),
      },
    });
    try {
      const page = await desktop.firstWindow();
      await page.getByRole('heading', { name: 'Explore', exact: true }).waitFor();
      const entry = join(profile, 'data/applications', `${applicationId}.desktop`);
      await expect
        .poll(async () => readFile(entry, 'utf8').catch(() => ''))
        .toContain(`"${image}"`);
      await access(join(profile, 'data/icons', `${applicationId}.png`));
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      const about = page.getByRole('region', { name: 'About', exact: true });
      const version = await desktop.evaluate(({ app }) => app.getVersion());
      await about.scrollIntoViewIfNeeded();
      await expect(
        about.getByText(`Version ${version}`, { exact: true }).isVisible(),
      ).resolves.toBe(true);
      await about.screenshot({ path: '/tmp/auto-digger-about.png' });
      await page.getByRole('button', { name: 'Enable MCP', exact: true }).click();
      const status = await page.evaluate(async () => window.researchAccess?.status());
      if (!status?.ok || !status.value.enabled)
        throw new Error('Packaged research access unavailable');
      expect(status.value.configuration.args[0]).toBe(
        join(await desktop.evaluate(({ app }) => app.getAppPath()), 'out/main/mcp.js'),
      );
      await client.connect(new StdioClientTransport(status.value.configuration));
      expect(
        await client.callTool({ name: 'create_crate', arguments: { name: 'Package check' } }),
      ).toMatchObject({ isError: false });
      await page.getByRole('button', { name: 'Crates', exact: true }).click();
      expect(
        await page.getByRole('combobox', { name: 'Active crate', exact: true }).textContent(),
      ).toContain('Package check');
    } finally {
      await client.close();
      await desktop.close();
      await rm(profile, { recursive: true, force: true });
      await rm(extracted, { recursive: true, force: true });
    }
  },
);
