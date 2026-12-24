import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '@core/i18n';
import { isWindows } from '@core/utils/path';
import type { RmvaRtpDetection, RmvaRtpValidation } from '../rtpResolver';
import type { RmvaDefaultProject } from '../templateBridge';

const FULL_DEFAULT_FILE_NAMES = [
  'Actors.rvdata2',
  'Classes.rvdata2',
  'Skills.rvdata2',
  'Items.rvdata2',
  'Weapons.rvdata2',
  'Armors.rvdata2',
  'Enemies.rvdata2',
  'Troops.rvdata2',
  'States.rvdata2',
  'Animations.rvdata2',
  'Tilesets.rvdata2',
  'CommonEvents.rvdata2',
  'System.rvdata2',
  'MapInfos.rvdata2',
  'Map001.rvdata2',
  'Scripts.rvdata2'
] as const;

function buildFullDefaultFiles(omitName?: string): Readonly<Record<string, readonly number[]>> {
  const entries: [string, readonly number[]][] = [];
  for (const name of FULL_DEFAULT_FILE_NAMES) {
    if (name === omitName) continue;
    entries.push([name, [4, 8, 17]]);
  }
  return Object.fromEntries(entries);
}

const resolverMocks = vi.hoisted(() => ({
  detectRmvaRtp: vi.fn<(sourceProjectPath?: string) => Promise<RmvaRtpDetection>>(),
  validateRmvaRtpPath: vi.fn<(candidatePath: string) => Promise<RmvaRtpValidation>>(),
  browseRmvaRtpDirectory: vi.fn<() => Promise<string | null>>()
}));

const bridgeMocks = vi.hoisted(() => ({
  readRmvaDefaultProject: vi.fn<(installationPath?: string) => Promise<RmvaDefaultProject>>(),
  readRmvaNativeRuntime: vi.fn<(installationPath: string, executablePath?: string) => Promise<{ executableSource: string; files: Record<string, readonly number[]> }>>()
}));

const dialogMocks = vi.hoisted(() => ({
  openDirectoryDialog: vi.fn<(title?: string) => Promise<string | null>>()
}));

vi.mock('../rtpResolver', () => ({
  detectRmvaRtp: resolverMocks.detectRmvaRtp,
  validateRmvaRtpPath: resolverMocks.validateRmvaRtpPath,
  browseRmvaRtpDirectory: resolverMocks.browseRmvaRtpDirectory
}));

vi.mock('../templateBridge', () => ({
  readRmvaDefaultProject: bridgeMocks.readRmvaDefaultProject,
  readRmvaNativeRuntime: bridgeMocks.readRmvaNativeRuntime
}));

vi.mock('@core/services/dialogSystem', () => ({
  openDirectoryDialog: dialogMocks.openDirectoryDialog
}));

import RmvaCreationOptions from './RmvaCreationOptions.vue';

interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(reason: unknown): void;
}

function createDeferred<T>(): Deferred<T> {
  let resolveFn: (value: T) => void = () => undefined;
  let rejectFn: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
}

function latestEmission(wrapper: ReturnType<typeof mount>): readonly [Readonly<Record<string, unknown>>, boolean] | undefined {
  const events = wrapper.emitted('change');
  if (!events || events.length === 0) return undefined;
  return events[events.length - 1] as unknown as readonly [Readonly<Record<string, unknown>>, boolean];
}

describe('RmvaCreationOptions', () => {
  const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'platform');

  function setNavigatorPlatform(platform: string): void {
    Object.defineProperty(window.navigator, 'platform', {
      value: platform,
      configurable: true
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    setLocale('zh-CN');
    resolverMocks.detectRmvaRtp.mockResolvedValue({
      kind: 'found',
      rtpPath: '/installed/RTP',
      rtpName: 'RPGVXAce'
    });
    resolverMocks.validateRmvaRtpPath.mockImplementation(async (candidate: string) => {
      const trimmed = candidate.trim();
      if (trimmed.length === 0) return { valid: false, reason: 'empty' };
      if (trimmed === '/invalid') return { valid: false, reason: 'invalid' };
      return { valid: true, rtpPath: trimmed };
    });
    resolverMocks.browseRmvaRtpDirectory.mockResolvedValue(null);
    bridgeMocks.readRmvaDefaultProject.mockImplementation(async (candidatePath?: string) => ({
      installationPath: candidatePath ?? '/installed/RPG Maker VX Ace',
      files: buildFullDefaultFiles()
    }));
    bridgeMocks.readRmvaNativeRuntime.mockImplementation(async (installationPath: string) => ({
      executableSource: `${installationPath}/Game.exe`,
      files: {}
    }));
    dialogMocks.openDirectoryDialog.mockResolvedValue(null);
  });

  afterEach(() => {
    setLocale('en');
    if (originalPlatformDescriptor) {
      Object.defineProperty(window.navigator, 'platform', originalPlatformDescriptor);
    } else {
      Reflect.deleteProperty(window.navigator, 'platform');
    }
  });

  it('hides the native Game.exe runtime options on non-Windows platforms and still becomes ready', async () => {
    setNavigatorPlatform('MacIntel');
    const wrapper = mount(RmvaCreationOptions, {
      props: { source: { id: 'new' } }
    });

    await flushPromises();
    expect(wrapper.find('#rmva-native-executable').exists()).toBe(false);
    expect(bridgeMocks.readRmvaNativeRuntime).not.toHaveBeenCalled();
    expect(latestEmission(wrapper)).toEqual([
      { rtpPath: '/installed/RTP', installationPath: '/installed/RPG Maker VX Ace', nativeRuntime: false },
      true
    ]);
  });

  it('shows the native Game.exe runtime options on Windows platforms', async () => {
    setNavigatorPlatform('Win32');
    const wrapper = mount(RmvaCreationOptions, {
      props: { source: { id: 'new' } }
    });

    await flushPromises();
    expect(wrapper.find('#rmva-native-executable').exists()).toBe(true);
    expect(bridgeMocks.readRmvaNativeRuntime).toHaveBeenCalled();
    expect(latestEmission(wrapper)).toEqual([
      {
        rtpPath: '/installed/RTP',
        installationPath: '\\installed\\RPG Maker VX Ace',
        nativeRuntime: true,
        nativeExecutablePath: undefined
      },
      true
    ]);
  });

  it('shows both VX Ace installation path and RTP path for new projects and emits combined options when both are ready', async () => {
    const wrapper = mount(RmvaCreationOptions, {
      props: { source: { id: 'new' } }
    });

    await flushPromises();
    expect(wrapper.find('[data-testid="rmva-default-project-options"]').exists()).toBe(true);
    expect(wrapper.get<HTMLInputElement>('[data-testid="rmva-installation-input"]').element.value).toBe(
      '/installed/RPG Maker VX Ace'
    );
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('found');
    expect(wrapper.get<HTMLInputElement>('[data-testid="rmva-rtp-input"]').element.value).toBe('/installed/RTP');
    expect(wrapper.get('[data-testid="rmva-rtp-status"]').attributes('data-status')).toBe('found');
    expect(latestEmission(wrapper)).toEqual([
      { rtpPath: '/installed/RTP', installationPath: '/installed/RPG Maker VX Ace', nativeRuntime: isWindows() },
      true
    ]);
    expect(resolverMocks.browseRmvaRtpDirectory).not.toHaveBeenCalled();
    expect(dialogMocks.openDirectoryDialog).not.toHaveBeenCalled();

    setLocale('en');
    await flushPromises();
    expect(wrapper.get('label[for="rmva-creation-installation-path"]').text()).toBe('RPG Maker VX Ace installation path');
    expect(wrapper.get('label[for="rmva-creation-rtp-path"]').text()).toBe('RTP path');
  });

  it('blocks new project readiness when the installation is missing or incomplete even when RTP is valid', async () => {
    bridgeMocks.readRmvaDefaultProject.mockRejectedValueOnce(new Error('No local VX Ace installation'));

    const wrapper = mount(RmvaCreationOptions, {
      props: { source: { id: 'new' } }
    });
    await flushPromises();

    expect(wrapper.get('[data-testid="rmva-rtp-status"]').attributes('data-status')).toBe('found');
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('error');
    expect(latestEmission(wrapper)).toEqual([{ rtpPath: '/installed/RTP', installationPath: null, nativeRuntime: isWindows() }, false]);

    // Selecting an installation missing one of the 16 default files keeps creation blocked.
    bridgeMocks.readRmvaDefaultProject.mockResolvedValueOnce({
      installationPath: '/partial/VX Ace',
      files: buildFullDefaultFiles('Map001.rvdata2')
    });
    dialogMocks.openDirectoryDialog.mockResolvedValueOnce('/partial/VX Ace');
    await wrapper.get('[data-testid="rmva-installation-browse"]').trigger('click');
    await flushPromises();

    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('error');
    expect(latestEmission(wrapper)).toEqual([{ rtpPath: '/installed/RTP', installationPath: null, nativeRuntime: isWindows() }, false]);

    // Editing installation path validates on change (not per keystroke) and enables creation once all 16 files exist.
    bridgeMocks.readRmvaDefaultProject.mockClear();
    const instInput = wrapper.get('[data-testid="rmva-installation-input"]');
    const instEl = instInput.element;
    if (!(instEl instanceof HTMLInputElement)) throw new Error('Expected installation input');
    instEl.value = '/chosen/VX Ace';
    await instInput.trigger('input');
    expect(bridgeMocks.readRmvaDefaultProject).not.toHaveBeenCalled();

    await instInput.trigger('change');
    await flushPromises();
    expect(bridgeMocks.readRmvaDefaultProject).toHaveBeenCalledWith('/chosen/VX Ace');
    expect(latestEmission(wrapper)).toEqual([
      { rtpPath: '/installed/RTP', installationPath: '/chosen/VX Ace', nativeRuntime: isWindows() },
      true
    ]);
  });

  it('omits installation field and installationPath option for import sources and preserves existing import RTP behavior', async () => {
    const wrapper = mount(RmvaCreationOptions, {
      props: { source: { id: 'import' } }
    });

    await flushPromises();
    expect(wrapper.find('[data-testid="rmva-default-project-options"]').exists()).toBe(false);
    expect(bridgeMocks.readRmvaDefaultProject).not.toHaveBeenCalled();
    expect(resolverMocks.detectRmvaRtp).not.toHaveBeenCalled();
    expect(wrapper.get('[data-testid="rmva-rtp-status"]').attributes('data-status')).toBe('waiting');
    expect(wrapper.get<HTMLInputElement>('[data-testid="rmva-rtp-input"]').element.disabled).toBe(true);
    expect(latestEmission(wrapper)).toEqual([{ rtpPath: null }, false]);

    resolverMocks.detectRmvaRtp.mockResolvedValueOnce({
      kind: 'self-contained'
    });
    await wrapper.setProps({ source: { id: 'import', path: '/games/self-contained' } });
    await flushPromises();

    expect(resolverMocks.detectRmvaRtp).toHaveBeenCalledWith('/games/self-contained');
    expect(wrapper.get('[data-testid="rmva-rtp-status"]').attributes('data-status')).toBe('self-contained');
    expect(latestEmission(wrapper)).toEqual([{ rtpPath: null }, true]);
    expect(wrapper.find('[data-testid="rmva-rtp-input"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="rmva-rtp-browse"]').exists()).toBe(false);
    expect(latestEmission(wrapper)?.[0]).not.toHaveProperty('installationPath');
  });

  it('allows a new game without RTP and restores detection when enabled again', async () => {
    const wrapper = mount(RmvaCreationOptions, { props: { source: { id: 'new' } } });
    await flushPromises();
    await wrapper.get('[data-testid="rmva-use-rtp"]').setValue(false);
    await flushPromises();
    expect(latestEmission(wrapper)).toEqual([{ rtpPath: null, installationPath: '/installed/RPG Maker VX Ace', nativeRuntime: isWindows() }, true]);
    expect(wrapper.find('[data-testid="rmva-rtp-input"]').exists()).toBe(false);
    await wrapper.get('[data-testid="rmva-use-rtp"]').setValue(true);
    await flushPromises();
    expect(wrapper.get<HTMLInputElement>('[data-testid="rmva-rtp-input"]').element.value).toBe('/installed/RTP');
  });

  it('drops installationPath cleanly when switching from new source to import source', async () => {
    const wrapper = mount(RmvaCreationOptions, {
      props: { source: { id: 'new' } }
    });
    await flushPromises();
    expect(latestEmission(wrapper)).toEqual([
      { rtpPath: '/installed/RTP', installationPath: '/installed/RPG Maker VX Ace', nativeRuntime: isWindows() },
      true
    ]);

    await wrapper.setProps({ source: { id: 'import', path: '/games/imported' } });
    await flushPromises();

    expect(wrapper.find('[data-testid="rmva-default-project-options"]').exists()).toBe(false);
    expect(latestEmission(wrapper)).toEqual([{ rtpPath: '/installed/RTP' }, true]);
    expect(latestEmission(wrapper)?.[0]).not.toHaveProperty('installationPath');
  });

  it('marks ready false while validating and discards stale async validations across both RTP and installation fields', async () => {
    const firstRtp = createDeferred<RmvaRtpValidation>();
    const secondRtp = createDeferred<RmvaRtpValidation>();
    const firstInstall = createDeferred<RmvaDefaultProject>();
    const secondInstall = createDeferred<RmvaDefaultProject>();

    const wrapper = mount(RmvaCreationOptions, {
      props: { source: { id: 'new' } }
    });
    await flushPromises();

    resolverMocks.validateRmvaRtpPath
      .mockImplementationOnce(() => firstRtp.promise)
      .mockImplementationOnce(() => secondRtp.promise);

    const rtpInput = wrapper.get('[data-testid="rmva-rtp-input"]');
    const rtpElement = rtpInput.element;
    if (!(rtpElement instanceof HTMLInputElement)) throw new Error('Expected RTP input');
    rtpElement.value = '/stale-valid';
    await rtpInput.trigger('input');
    expect(latestEmission(wrapper)).toEqual([
      { rtpPath: null, installationPath: '/installed/RPG Maker VX Ace', nativeRuntime: isWindows() },
      false
    ]);
    expect(wrapper.get('[data-testid="rmva-rtp-status"]').attributes('data-status')).toBe('validating');

    rtpElement.value = '/latest-invalid';
    await rtpInput.trigger('input');

    secondRtp.resolve({ valid: false, reason: 'invalid' });
    await flushPromises();
    expect(wrapper.get('[data-testid="rmva-rtp-status"]').attributes('data-status')).toBe('invalid');
    expect(latestEmission(wrapper)).toEqual([
      { rtpPath: null, installationPath: '/installed/RPG Maker VX Ace', nativeRuntime: isWindows() },
      false
    ]);

    // Stale RTP validation resolving later must not overwrite the latest invalid state.
    firstRtp.resolve({ valid: true, rtpPath: '/stale-valid' });
    await flushPromises();
    expect(wrapper.get('[data-testid="rmva-rtp-status"]').attributes('data-status')).toBe('invalid');
    expect(latestEmission(wrapper)?.[1]).toBe(false);

    // Fix RTP, then verify stale installation validation is also discarded.
    rtpElement.value = '/fixed/RTP';
    await rtpInput.trigger('change');
    await flushPromises();
    expect(latestEmission(wrapper)?.[1]).toBe(true);

    bridgeMocks.readRmvaDefaultProject
      .mockImplementationOnce(() => firstInstall.promise)
      .mockImplementationOnce(() => secondInstall.promise);

    const instInput = wrapper.get('[data-testid="rmva-installation-input"]');
    const instElement = instInput.element;
    if (!(instElement instanceof HTMLInputElement)) throw new Error('Expected installation input');
    instElement.value = '/stale-install';
    await instInput.trigger('change');
    expect(latestEmission(wrapper)).toEqual([{ rtpPath: '/fixed/RTP', installationPath: null, nativeRuntime: isWindows() }, false]);

    instElement.value = '/bad-install';
    await instInput.trigger('change');
    secondInstall.reject(new Error('Invalid installation'));
    await flushPromises();
    expect(latestEmission(wrapper)).toEqual([{ rtpPath: '/fixed/RTP', installationPath: null, nativeRuntime: isWindows() }, false]);

    firstInstall.resolve({
      installationPath: '/stale-install',
      files: buildFullDefaultFiles()
    });
    await flushPromises();
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('error');
    expect(latestEmission(wrapper)).toEqual([{ rtpPath: '/fixed/RTP', installationPath: null, nativeRuntime: isWindows() }, false]);
  });

  it('opens the native directory picker only on Browse and supports Rescan after missing RTP detection', async () => {
    resolverMocks.detectRmvaRtp.mockResolvedValueOnce({
      kind: 'missing',
      rtpName: 'RPGVXAce'
    });

    const wrapper = mount(RmvaCreationOptions, {
      props: { source: { id: 'new' } }
    });
    await flushPromises();

    expect(wrapper.get('[data-testid="rmva-rtp-status"]').attributes('data-status')).toBe('missing');
    expect(latestEmission(wrapper)).toEqual([
      { rtpPath: null, installationPath: '/installed/RPG Maker VX Ace', nativeRuntime: isWindows() },
      false
    ]);
    expect(resolverMocks.browseRmvaRtpDirectory).not.toHaveBeenCalled();

    resolverMocks.browseRmvaRtpDirectory.mockResolvedValueOnce('/picked/RTP');
    await wrapper.get('[data-testid="rmva-rtp-browse"]').trigger('click');
    await flushPromises();

    expect(resolverMocks.browseRmvaRtpDirectory).toHaveBeenCalledTimes(1);
    expect(wrapper.get<HTMLInputElement>('[data-testid="rmva-rtp-input"]').element.value).toBe('/picked/RTP');
    expect(latestEmission(wrapper)).toEqual([
      { rtpPath: '/picked/RTP', installationPath: '/installed/RPG Maker VX Ace', nativeRuntime: isWindows() },
      true
    ]);

    resolverMocks.detectRmvaRtp.mockResolvedValueOnce({
      kind: 'found',
      rtpPath: '/rescanned/RTP',
      rtpName: 'RPGVXAce'
    });
    await wrapper.get('[data-testid="rmva-rtp-rescan"]').trigger('click');
    await flushPromises();

    expect(wrapper.get<HTMLInputElement>('[data-testid="rmva-rtp-input"]').element.value).toBe('/rescanned/RTP');
    expect(latestEmission(wrapper)).toEqual([
      { rtpPath: '/rescanned/RTP', installationPath: '/installed/RPG Maker VX Ace', nativeRuntime: isWindows() },
      true
    ]);
  });
});
