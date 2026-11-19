import { beforeEach, describe, expect, it, vi } from 'vitest';

const fsMocks = vi.hoisted(() => ({
  readDirMock: vi.fn(),
  existsMock: vi.fn(),
  readFileMock: vi.fn(),
  invokeMock: vi.fn()
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  readDir: fsMocks.readDirMock,
  exists: fsMocks.existsMock,
  readFile: fsMocks.readFileMock
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: fsMocks.invokeMock }));

const confMocks = vi.hoisted(() => ({ readRmConfMock: vi.fn() }));
vi.mock('./readRmConf', () => ({ readRmConf: confMocks.readRmConfMock }));

import { planRmvaLanding, rmvaAssetLandingProvider } from './assetLanding';
import { LandingRejectedError } from '@core/assetLanding/commit';
import type { AssetLandingAsset } from '@core/plugins/types';

const context = { projectPath: '/game', templateId: 'rmva' };

const hero: AssetLandingAsset = {
  id: 'node-1',
  fileName: 'hero.png',
  mimeType: 'image/png',
  bytes: new Uint8Array([1, 2, 3])
};

const atlas: AssetLandingAsset = {
  id: 'atlas-1',
  fileName: 'hero.json',
  mimeType: 'application/json',
  bytes: new Uint8Array([123, 125]),
  role: 'sidecar'
};

const theme: AssetLandingAsset = {
  id: 'audio-1',
  fileName: 'theme.ogg',
  mimeType: 'audio/ogg',
  bytes: new Uint8Array([79, 103, 103, 83])
};

const expectedTargets = [
  ['characters', 'Graphics', 'Characters'],
  ['faces', 'Graphics', 'Faces'],
  ['battlers', 'Graphics', 'Battlers'],
  ['pictures', 'Graphics', 'Pictures'],
  ['parallaxes', 'Graphics', 'Parallaxes'],
  ['battlebacks1', 'Graphics', 'Battlebacks1'],
  ['battlebacks2', 'Graphics', 'Battlebacks2'],
  ['animations', 'Graphics', 'Animations'],
  ['system', 'Graphics', 'System'],
  ['titles1', 'Graphics', 'Titles1'],
  ['titles2', 'Graphics', 'Titles2'],
  ['tilesets', 'Graphics', 'Tilesets'],
  ['bgm', 'Audio', 'BGM'],
  ['bgs', 'Audio', 'BGS'],
  ['me', 'Audio', 'ME'],
  ['se', 'Audio', 'SE']
] as const;

/** Directory listings keyed by the directory the code will ask for. */
function withDirs(dirs: Record<string, string[]>): void {
  fsMocks.readDirMock.mockImplementation(async (dir: string) => {
    const names = dirs[dir];
    if (names === undefined) throw new Error(`ENOENT ${dir}`);
    return names.map((name) => ({ name, isFile: true }));
  });
}

const PROJECT_CHARACTERS = '/game/RMProject/Graphics/Characters';
const RTP_CHARACTERS = '/rtp/Graphics/Characters';

describe('RMVA asset landing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fsMocks.existsMock.mockResolvedValue(true);
    fsMocks.readFileMock.mockResolvedValue(new Uint8Array([9, 9, 9]));
    fsMocks.invokeMock.mockResolvedValue(undefined);
    confMocks.readRmConfMock.mockResolvedValue(null);
    withDirs({});
  });

  describe('planning', () => {
    it('lands under configured project_path while preserving Graphics/Characters', async () => {
      confMocks.readRmConfMock.mockResolvedValue({ projectPath: 'custom/Game', rtpPath: '' });

      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.writes[0]?.destinationPath).toBe('/game/custom/Game/Graphics/Characters/hero.png');
    });

    it('blocks metadata sidecars that RMVA Graphics targets cannot represent', async () => {
      const plan = await planRmvaLanding(context, 'characters', [atlas]);

      expect(plan.commitBlocked).toBe(true);
      expect(plan.conflicts).toContainEqual(
        expect.objectContaining({
          kind: 'unsupportedMimeType',
          severity: 'block',
          assetId: 'atlas-1'
        })
      );
      expect(plan.writes).toEqual([]);
    });

    it('blocks audio artifacts from RMVA Graphics targets', async () => {
      const plan = await planRmvaLanding(context, 'pictures', [theme]);

      expect(plan.commitBlocked).toBe(true);
      expect(plan.conflicts).toContainEqual(
        expect.objectContaining({
          kind: 'unsupportedMimeType',
          severity: 'block',
          assetId: 'audio-1'
        })
      );
      expect(plan.writes).toEqual([]);
    });

    it('blocks image artifacts from RMVA Audio targets while accepting supported audio', async () => {
      const imagePlan = await planRmvaLanding(context, 'bgm', [hero]);
      const audioPlan = await planRmvaLanding(context, 'bgm', [theme]);

      expect(imagePlan.conflicts).toContainEqual(
        expect.objectContaining({ kind: 'unsupportedMimeType', assetId: 'node-1' })
      );
      expect(imagePlan.writes).toEqual([]);
      expect(audioPlan.conflicts).toEqual([]);
      expect(audioPlan.writes[0]?.destinationPath).toBe('/game/RMProject/Audio/BGM/theme.ogg');
    });

    it('lands a new file with no conflicts', async () => {
      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.conflicts).toEqual([]);
      expect(plan.commitBlocked).toBe(false);
      expect(plan.writes).toHaveLength(1);
      expect(plan.writes[0]?.destinationPath).toBe(`${PROJECT_CHARACTERS}/hero.png`);
      expect(plan.writes[0]?.displayPath).toBe('Graphics/Characters/hero.png');
    });

    it('accepts PNG artifacts supported by the target', async () => {
      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.commitBlocked).toBe(false);
      expect(plan.conflicts).toEqual([]);
      expect(plan.writes).toHaveLength(1);
      expect(plan.writes[0]?.assetId).toBe('node-1');
    });

    it('guards a new file with a missing-path precondition', async () => {
      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.writes[0]?.preconditions).toContainEqual({
        kind: 'pathMissing',
        path: `${PROJECT_CHARACTERS}/hero.png`
      });
    });

    it('reports an exact overwrite as confirmable and pins the file by hash', async () => {
      withDirs({ [PROJECT_CHARACTERS]: ['hero.png'] });

      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.commitBlocked).toBe(false);
      expect(plan.conflicts).toHaveLength(1);
      expect(plan.conflicts[0]).toMatchObject({
        kind: 'projectOverwrite',
        severity: 'confirm',
        existingPath: `${PROJECT_CHARACTERS}/hero.png`
      });
      // Pinned by content, not just by path: if the file changes between the
      // dialog and the write, the backend refuses.
      expect(plan.writes[0]?.preconditions).toContainEqual(
        expect.objectContaining({ kind: 'pathHashEquals', path: `${PROJECT_CHARACTERS}/hero.png` })
      );
    });

    it('blocks a name that differs only in case', async () => {
      // RPG Maker resolves by basename ignoring case, so both files cannot
      // coexist and the user cannot control which wins.
      withDirs({ [PROJECT_CHARACTERS]: ['Hero.png'] });

      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.commitBlocked).toBe(true);
      expect(plan.conflicts[0]).toMatchObject({
        kind: 'projectCaseCollision',
        severity: 'block',
        existingPath: `${PROJECT_CHARACTERS}/Hero.png`
      });
    });

    it('blocks a name that differs only in extension', async () => {
      // Graphics are referenced without an extension, so hero.jpg and hero.png
      // are the same asset to the engine.
      withDirs({ [PROJECT_CHARACTERS]: ['hero.jpg'] });

      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.commitBlocked).toBe(true);
      expect(plan.conflicts[0]?.kind).toBe('projectCaseCollision');
    });

    it('warns when landing would shadow an RTP asset', async () => {
      confMocks.readRmConfMock.mockResolvedValue({ rtpPath: '/rtp' });
      withDirs({ [RTP_CHARACTERS]: ['Hero.png'] });

      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.commitBlocked).toBe(false);
      expect(plan.conflicts).toHaveLength(1);
      expect(plan.conflicts[0]).toMatchObject({
        kind: 'externalShadow',
        severity: 'confirm',
        shadowedPath: `${RTP_CHARACTERS}/Hero.png`
      });
    });

    it('does not invent a shadow conflict when the project has no RTP', async () => {
      // Silence is correct here - there is nothing to shadow.
      confMocks.readRmConfMock.mockResolvedValue(null);

      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.conflicts).toEqual([]);
    });

    it('does not invent a shadow conflict when rtpPath is blank', async () => {
      confMocks.readRmConfMock.mockResolvedValue({ rtpPath: '   ' });

      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.conflicts).toEqual([]);
    });

    it('blocks when the RTP lookup fails outright', async () => {
      // Not knowing whether we would shadow is different from knowing we would
      // not. Reporting no conflict would claim a safety we cannot vouch for.
      confMocks.readRmConfMock.mockRejectedValue(new Error('rm_conf.json unreadable'));

      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.commitBlocked).toBe(true);
      expect(plan.conflicts[0]).toMatchObject({
        kind: 'conflictStateUnknown',
        severity: 'block'
      });
      expect(plan.conflicts[0]?.message).toContain('rm_conf.json unreadable');
    });

    it('blocks an unknown landing target instead of guessing a folder', async () => {
      const plan = await planRmvaLanding(context, 'not-a-target', [hero]);

      expect(plan.commitBlocked).toBe(true);
      expect(plan.writes).toEqual([]);
      expect(plan.conflicts[0]?.kind).toBe('conflictStateUnknown');
    });

    it('reports overwrite and shadow together when both apply', async () => {
      confMocks.readRmConfMock.mockResolvedValue({ rtpPath: '/rtp' });
      withDirs({ [PROJECT_CHARACTERS]: ['hero.png'], [RTP_CHARACTERS]: ['hero.png'] });

      const plan = await planRmvaLanding(context, 'characters', [hero]);

      expect(plan.conflicts.map((conflict) => conflict.kind).sort()).toEqual([
        'externalShadow',
        'projectOverwrite'
      ]);
      expect(plan.commitBlocked).toBe(false);
    });

    it.each([
      ['battlebacks1', hero, '/game/RMProject/Graphics/Battlebacks1', '/rtp/Graphics/Battlebacks1'],
      ['bgm', theme, '/game/RMProject/Audio/BGM', '/rtp/Audio/BGM']
    ])('checks project overwrite and RTP shadow conflicts for the new %s target', async (targetId, asset, projectDir, rtpDir) => {
      confMocks.readRmConfMock.mockResolvedValue({ rtpPath: '/rtp' });
      withDirs({ [projectDir]: [asset.fileName], [rtpDir]: [asset.fileName] });

      const plan = await planRmvaLanding(context, targetId, [asset]);

      expect(plan.conflicts.map((conflict) => conflict.kind).sort()).toEqual([
        'externalShadow',
        'projectOverwrite'
      ]);
      expect(plan.writes[0]?.preconditions).toContainEqual(
        expect.objectContaining({ kind: 'pathHashEquals', path: `${projectDir}/${asset.fileName}` })
      );
    });
  });

  describe('targets', () => {
    it('checks the configured project_path Graphics root', async () => {
      confMocks.readRmConfMock.mockResolvedValue({ projectPath: '/game/custom/Game', rtpPath: '' });

      await rmvaAssetLandingProvider.listTargets(context);

      expect(fsMocks.existsMock).toHaveBeenCalledWith('/game/custom/Game/Graphics');
    });

    it('offers all RMVA asset targets with the correct project paths', async () => {
      const targets = await rmvaAssetLandingProvider.listTargets(context);

      expect(targets.map((target) => target.id)).toEqual(expectedTargets.map(([id]) => id));
      for (const [id, root, subfolder] of expectedTargets) {
        const asset = root === 'Graphics' ? hero : theme;
        const plan = await planRmvaLanding(context, id, [asset]);
        expect(plan.writes[0]?.destinationPath).toBe(
          `/game/RMProject/${root}/${subfolder}/${asset.fileName}`
        );
      }
    });

    it('uses configured and fallback RMVA roots for both top-level asset directories', async () => {
      confMocks.readRmConfMock.mockResolvedValue({ projectPath: 'custom/Game', rtpPath: '' });
      const configuredGraphics = await planRmvaLanding(context, 'parallaxes', [hero]);
      const configuredAudio = await planRmvaLanding(context, 'se', [theme]);
      confMocks.readRmConfMock.mockResolvedValue(null);
      const fallbackGraphics = await planRmvaLanding(context, 'parallaxes', [hero]);
      const fallbackAudio = await planRmvaLanding(context, 'se', [theme]);

      expect(configuredGraphics.writes[0]?.destinationPath).toBe(
        '/game/custom/Game/Graphics/Parallaxes/hero.png'
      );
      expect(configuredAudio.writes[0]?.destinationPath).toBe('/game/custom/Game/Audio/SE/theme.ogg');
      expect(fallbackGraphics.writes[0]?.destinationPath).toBe(
        '/game/RMProject/Graphics/Parallaxes/hero.png'
      );
      expect(fallbackAudio.writes[0]?.destinationPath).toBe('/game/RMProject/Audio/SE/theme.ogg');
    });

    it('offers nothing when the project has no Graphics root', async () => {
      fsMocks.existsMock.mockResolvedValue(false);

      expect(await rmvaAssetLandingProvider.listTargets(context)).toEqual([]);
    });
  });

  describe('committing', () => {
    it('refuses unsupported artifacts before invoking the backend', async () => {
      await expect(
        rmvaAssetLandingProvider.commitLanding({
          context,
          targetId: 'characters',
          assets: [atlas],
          acknowledgedConflictIds: ['unsupportedMimeType:atlas-1']
        })
      ).rejects.toBeInstanceOf(LandingRejectedError);
      expect(fsMocks.invokeMock).not.toHaveBeenCalled();
    });

    it('writes through the backend and reports what landed', async () => {
      const result = await rmvaAssetLandingProvider.commitLanding({
        context,
        targetId: 'characters',
        assets: [hero],
        acknowledgedConflictIds: []
      });

      expect(fsMocks.invokeMock).toHaveBeenCalledWith(
        'asset_landing_commit',
        expect.objectContaining({ projectRoot: '/game' })
      );
      expect(result.written).toEqual([
        { assetId: 'node-1', destinationPath: `${PROJECT_CHARACTERS}/hero.png` }
      ]);
    });

    it('forwards preconditions so the backend can re-check them', async () => {
      await rmvaAssetLandingProvider.commitLanding({
        context,
        targetId: 'characters',
        assets: [hero],
        acknowledgedConflictIds: []
      });

      const payload = fsMocks.invokeMock.mock.calls[0]?.[1] as {
        files: { preconditions: unknown[] }[];
      };
      expect(payload.files[0]?.preconditions.length).toBeGreaterThan(0);
    });

    it('refuses to write when a conflict was never acknowledged', async () => {
      withDirs({ [PROJECT_CHARACTERS]: ['hero.png'] });

      await expect(
        rmvaAssetLandingProvider.commitLanding({
          context,
          targetId: 'characters',
          assets: [hero],
          acknowledgedConflictIds: []
        })
      ).rejects.toBeInstanceOf(LandingRejectedError);
      expect(fsMocks.invokeMock).not.toHaveBeenCalled();
    });

    it('writes once the overwrite is acknowledged', async () => {
      withDirs({ [PROJECT_CHARACTERS]: ['hero.png'] });

      await rmvaAssetLandingProvider.commitLanding({
        context,
        targetId: 'characters',
        assets: [hero],
        acknowledgedConflictIds: ['projectOverwrite:node-1']
      });

      expect(fsMocks.invokeMock).toHaveBeenCalledTimes(1);
    });

    it('refuses a conflict that appeared after the plan was reviewed', async () => {
      // The user acknowledged nothing because prepare found nothing. A file
      // then appeared. Commit recomputes and must not proceed on that consent.
      const plan = await planRmvaLanding(context, 'characters', [hero]);
      expect(plan.conflicts).toEqual([]);

      withDirs({ [PROJECT_CHARACTERS]: ['hero.png'] });

      await expect(
        rmvaAssetLandingProvider.commitLanding({
          context,
          targetId: 'characters',
          assets: [hero],
          acknowledgedConflictIds: []
        })
      ).rejects.toThrow(/changed since you reviewed it/);
      expect(fsMocks.invokeMock).not.toHaveBeenCalled();
    });

    it('never writes when a blocking conflict is present, acknowledged or not', async () => {
      withDirs({ [PROJECT_CHARACTERS]: ['Hero.png'] });

      await expect(
        rmvaAssetLandingProvider.commitLanding({
          context,
          targetId: 'characters',
          assets: [hero],
          acknowledgedConflictIds: ['projectCaseCollision:node-1']
        })
      ).rejects.toBeInstanceOf(LandingRejectedError);
      expect(fsMocks.invokeMock).not.toHaveBeenCalled();
    });

    it('surfaces a backend refusal instead of reporting success', async () => {
      // A precondition the backend re-checked and rejected. Claiming the assets
      // landed would be a lie the user acts on.
      fsMocks.invokeMock.mockRejectedValue({
        code: 'precondition_hash_mismatch',
        path: `${PROJECT_CHARACTERS}/hero.png`,
        cause: 'this file changed after the landing was reviewed'
      });

      await expect(
        rmvaAssetLandingProvider.commitLanding({
          context,
          targetId: 'characters',
          assets: [hero],
          acknowledgedConflictIds: []
        })
      ).rejects.toMatchObject({ code: 'precondition_hash_mismatch' });
    });

    it('does not call the backend for an empty asset list', async () => {
      const result = await rmvaAssetLandingProvider.commitLanding({
        context,
        targetId: 'characters',
        assets: [],
        acknowledgedConflictIds: []
      });

      expect(result.written).toEqual([]);
      expect(fsMocks.invokeMock).not.toHaveBeenCalled();
    });
  });
});
