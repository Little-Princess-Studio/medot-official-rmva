import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '@core/i18n';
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

const bridgeMocks = vi.hoisted(() => ({
  readRmvaDefaultProject: vi.fn<(installationPath?: string) => Promise<RmvaDefaultProject>>()
}));

const dialogMocks = vi.hoisted(() => ({
  openDirectoryDialog: vi.fn<(title?: string) => Promise<string | null>>()
}));

vi.mock('../templateBridge', () => ({
  readRmvaDefaultProject: bridgeMocks.readRmvaDefaultProject
}));

vi.mock('@core/services/dialogSystem', () => ({
  openDirectoryDialog: dialogMocks.openDirectoryDialog
}));

import RmvaDefaultProjectOptions from './RmvaDefaultProjectOptions.vue';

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

function latestEmission(wrapper: ReturnType<typeof mount>): readonly [string | null, boolean] | undefined {
  const events = wrapper.emitted('change');
  if (!events || events.length === 0) return undefined;
  return events[events.length - 1] as unknown as readonly [string | null, boolean];
}

describe('RmvaDefaultProjectOptions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setLocale('zh-CN');
    bridgeMocks.readRmvaDefaultProject.mockImplementation(async (candidatePath?: string) => ({
      installationPath: candidatePath ?? '/installed/RPG Maker VX Ace',
      files: buildFullDefaultFiles()
    }));
    dialogMocks.openDirectoryDialog.mockResolvedValue(null);
  });

  afterEach(() => {
    setLocale('en');
  });

  it('automatically reads the 16-file default project on mount and populates the visible path', async () => {
    const wrapper = mount(RmvaDefaultProjectOptions);

    await flushPromises();
    expect(bridgeMocks.readRmvaDefaultProject).toHaveBeenCalledTimes(1);
    expect(bridgeMocks.readRmvaDefaultProject).toHaveBeenCalledWith();
    expect(wrapper.get<HTMLInputElement>('[data-testid="rmva-installation-input"]').element.value).toBe(
      '/installed/RPG Maker VX Ace'
    );
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('found');
    expect(latestEmission(wrapper)).toEqual(['/installed/RPG Maker VX Ace', true]);
    expect(dialogMocks.openDirectoryDialog).not.toHaveBeenCalled();

    setLocale('en');
    await flushPromises();
    expect(wrapper.get('label').text()).toBe('RPG Maker VX Ace installation path');
  });

  it('does not invoke readRmvaDefaultProject per keystroke, revokes readiness while dirty, and validates on change', async () => {
    const wrapper = mount(RmvaDefaultProjectOptions);
    await flushPromises();
    bridgeMocks.readRmvaDefaultProject.mockClear();

    const input = wrapper.get('[data-testid="rmva-installation-input"]');
    const element = input.element;
    if (!(element instanceof HTMLInputElement)) throw new Error('Expected installation input');

    element.value = '/custom/VX';
    await input.trigger('input');
    element.value = '/custom/VX Ace';
    await input.trigger('input');

    // Editing must not pull megabytes of rvdata2 payloads on each keystroke.
    expect(bridgeMocks.readRmvaDefaultProject).not.toHaveBeenCalled();
    expect(latestEmission(wrapper)).toEqual([null, false]);

    await input.trigger('change');
    await flushPromises();

    expect(bridgeMocks.readRmvaDefaultProject).toHaveBeenCalledTimes(1);
    expect(bridgeMocks.readRmvaDefaultProject).toHaveBeenCalledWith('/custom/VX Ace');
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('valid');
    expect(latestEmission(wrapper)).toEqual(['/custom/VX Ace', true]);
  });

  it('rejects missing or incomplete (<16 files) default projects without any self-authored fallback', async () => {
    bridgeMocks.readRmvaDefaultProject.mockRejectedValueOnce(new Error('VX Ace installation not found'));
    const wrapper = mount(RmvaDefaultProjectOptions);
    await flushPromises();

    const status = wrapper.get('[data-testid="rmva-installation-status"]');
    expect(status.attributes('data-status')).toBe('error');
    expect(status.attributes('role')).toBe('alert');
    expect(status.text()).toContain('VX Ace installation not found');
    expect(wrapper.get('[data-testid="rmva-installation-input"]').attributes('aria-invalid')).toBe('true');
    expect(latestEmission(wrapper)).toEqual([null, false]);

    // Selecting a directory missing Scripts.rvdata2 (only 15 files) must stay not-ready.
    bridgeMocks.readRmvaDefaultProject.mockResolvedValueOnce({
      installationPath: '/incomplete/VX Ace',
      files: buildFullDefaultFiles('Scripts.rvdata2')
    });
    dialogMocks.openDirectoryDialog.mockResolvedValueOnce('/incomplete/VX Ace');

    await wrapper.get('[data-testid="rmva-installation-browse"]').trigger('click');
    await flushPromises();

    expect(dialogMocks.openDirectoryDialog).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('error');
    expect(wrapper.get('[data-testid="rmva-installation-status"]').text()).toContain('Scripts.rvdata2');
    expect(latestEmission(wrapper)).toEqual([null, false]);

    // Rescanning when a complete installation becomes available restores readiness.
    bridgeMocks.readRmvaDefaultProject.mockResolvedValueOnce({
      installationPath: '/recovered/VX Ace',
      files: buildFullDefaultFiles()
    });
    await wrapper.get('[data-testid="rmva-installation-rescan"]').trigger('click');
    await flushPromises();

    expect(wrapper.get<HTMLInputElement>('[data-testid="rmva-installation-input"]').element.value).toBe(
      '/recovered/VX Ace'
    );
    expect(latestEmission(wrapper)).toEqual(['/recovered/VX Ace', true]);
  });

  it('shows friendly cross-platform guidance instead of raw HKLM registry error when registry detection fails', async () => {
    bridgeMocks.readRmvaDefaultProject.mockRejectedValueOnce(
      new Error(
        'RPG Maker VX Ace is not installed: HKLM\\SOFTWARE\\Enterbrain\\RPGVXAce\\ApplicationPath was not found. Pass installationPath to use a portable copy.'
      )
    );
    const wrapper = mount(RmvaDefaultProjectOptions);
    await flushPromises();

    const status = wrapper.get('[data-testid="rmva-installation-status"]');
    expect(status.attributes('data-status')).toBe('manual-required');
    expect(status.attributes('role')).toBe('status');
    expect(status.text()).not.toContain('HKLM\\SOFTWARE');
    expect(status.text()).toContain('Steam');
    expect(latestEmission(wrapper)).toEqual([null, false]);
  });

  it('discards stale async responses from both automatic detection and manual validation', async () => {
    const initialDetect = createDeferred<RmvaDefaultProject>();
    const firstCheck = createDeferred<RmvaDefaultProject>();
    const secondCheck = createDeferred<RmvaDefaultProject>();

    bridgeMocks.readRmvaDefaultProject.mockImplementationOnce(() => initialDetect.promise);
    const wrapper = mount(RmvaDefaultProjectOptions);
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('detecting');

    const input = wrapper.get('[data-testid="rmva-installation-input"]');
    const element = input.element;
    if (!(element instanceof HTMLInputElement)) throw new Error('Expected installation input');

    // User chooses an installation before initial automatic detection settles.
    bridgeMocks.readRmvaDefaultProject.mockImplementationOnce(() => firstCheck.promise);
    element.value = '/stale-good';
    await input.trigger('change');
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('validating');
    expect(latestEmission(wrapper)).toEqual([null, false]);

    // Stale initial auto-detection resolving now must be ignored.
    initialDetect.resolve({
      installationPath: '/stale-auto-detected',
      files: buildFullDefaultFiles()
    });
    await flushPromises();
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('validating');
    expect(latestEmission(wrapper)).toEqual([null, false]);

    bridgeMocks.readRmvaDefaultProject.mockImplementationOnce(() => secondCheck.promise);
    element.value = '/latest-bad';
    await input.trigger('change');

    secondCheck.reject(new Error('Missing Data/Scripts.rvdata2'));
    await flushPromises();
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('error');
    expect(latestEmission(wrapper)).toEqual([null, false]);

    // Earlier manual validation resolving out of order must not overwrite the latest failure.
    firstCheck.resolve({
      installationPath: '/stale-good',
      files: buildFullDefaultFiles()
    });
    await flushPromises();
    expect(wrapper.get('[data-testid="rmva-installation-status"]').attributes('data-status')).toBe('error');
    expect(latestEmission(wrapper)).toEqual([null, false]);
  });
});
