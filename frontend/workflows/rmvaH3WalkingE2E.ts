import type { TemplateCanvasWorkflowFactory } from '@core/plugins/types';
import type { TransformKind } from '@core/store/assetCanvasModel';
import type { TransformParamUpdate } from '@core/store/assetCanvasStoreTypes';
import { loadSampleWalkingTemplate } from '@core/services/sampleWalkingTemplate';

export const RMVA_H3_E2E_WORKFLOW_ID = 'rmva-walking-h3-e2e';
export const RMVA_H3_E2E_WORKFLOW_KIND = 'walking-h3-e2e';
export const RMVA_H3_E2E_PROJECT_TEMPLATE_ID = 'rmva';

export const RMVA_H3_E2E_DEFAULT_PROMPTS = {
  down: [
    'Exaggerated cartoon walking cycle, DOWN direction facing the camera, seamless loop, one character filling the view, flat solid background.',
    '',
    'SAME CHARACTER every frame: preserve exact appearance, proportions, hair, outfit, and held prop from the appearance reference.',
    '',
    'FACE LOCK: expressionless neutral face, eyes forward, mouth a short flat line, NO smile, NO expression drift.',
    '',
    'GAIT, large motion amplitude: wide stride, exaggerated walk, one foot lifts clearly off the ground at a time, knee raised high, outfit hem swings left and right with each step, noticeable vertical bob, clear silhouette change every step; free arm swings widely forward and back with a clear gap from the torso.'
  ].join('\n'),
  left: [
    'Pixel art character walking, continuous smooth walking animation, seamless loop, LEFT direction, character in full side view (profile) facing left, one single frame filling the whole view, no split panels, no sprite sheet grid, flat solid background.',
    '',
    'SIDE VIEW LOCK: strict left-facing side profile view, looking left, walking to the left, never turning toward the camera.',
    '',
    'FACE & PROP LOCK: neutral expression, preserve exact appearance and held prop from the appearance reference in the same position every frame.',
    '',
    'WALK: clear alternating left and right footsteps, shoes visibly stepping forward and backward, outfit hem sways forward and back with each step; free arm swings widely forward and back every step with a clear gap from the body; distinct arm position between first and last frame.'
  ].join('\n'),
  up: [
    'Pixel art RPG Maker VX Ace walking loop, seamless loop, UP direction: character faces entirely away from the viewer, back fully turned to the camera.',
    '',
    'BACK VIEW LOCK: show only the back of the head and back of the outfit — no face, no eyes, no mouth visible, face completely turned away and hidden. Preserve image 1 identity and palette.',
    '',
    'FRAMING: single frame fills the whole view, no split panels, no sprite sheet grid, flat solid background.',
    '',
    'WALK: clear alternating left and right footsteps, shoes visibly stepping forward and backward, outfit hem sways forward and back with each step; free arm swings widely forward and back with a clear gap from the body; distinct arm position between first and last frame.'
  ].join('\n')
} as const;

export const RMVA_H3_E2E_DEFAULTS = {
  chromaKey: {
    keyColor: '#979797',
    tolerance: 34,
    smoothness: 0,
    spill: 0
  },
  walkingNormalize: {
    mode: 'bboxBox' as const,
    cellWidth: 64,
    cellHeight: 64,
    targetHeight: 63,
    offsetY: 1,
    alphaThreshold: 16
  },
  composeSpriteSheet: {
    columns: 3,
    padding: 0,
    powerOfTwo: false,
    outputFormat: 'png' as const
  },
  gifPreview: {
    delayMs: 150,
    sequence: [0, 1, 2, 1] as const
  }
} as const;

export const insertRmvaH3WalkingE2EWorkflow: TemplateCanvasWorkflowFactory = async ({ kind, position, scope }) => {
  if (kind !== RMVA_H3_E2E_WORKFLOW_KIND || scope === undefined) {
    return { status: 'refused', reason: scope === undefined ? 'missing_graph' : 'unsupported_kind' };
  }

  const at = (x: number, y: number) => ({ x: position.x + x, y: position.y + y });

  const addTransform = (
    transformKind: TransformKind,
    label: string,
    x: number,
    y: number,
    params?: TransformParamUpdate
  ): string => {
    const node = scope.addTransformNode(transformKind, label, at(x, y));
    node.labelIsDefault = false;
    if (params !== undefined) scope.setTransformParams(node.id, params);
    return node.id;
  };

  const templateBytes = await loadSampleWalkingTemplate();
  const templateNode = scope.addSourceNode('Walking Template (144x256)', templateBytes, 'image/png', at(0, 0));
  templateNode.labelIsDefault = false;

  const appearanceSource = scope.addSourceNode('Character Appearance Reference', templateBytes, 'image/png', at(0, 340));
  appearanceSource.labelIsDefault = false;

  const neutralTpl = addTransform('frameAdjust', 'Prepare Neutral Template (384x512)', 280, 260, {
    crop: { x: 48, y: 0, width: 48, height: 64 },
    resize: { width: 384, height: 512 },
    cell: { width: 384, height: 512 },
    offset: { x: 0, y: 0 },
    sampling: 'nearest'
  });
  scope.connect(templateNode.id, neutralTpl, { artifactSlotKeys: ['primary'] });

  const dressingNode = scope.addGenerationNode('Template Appearance (Qwen)', at(580, 300));
  dressingNode.labelIsDefault = false;
  scope.setGenerationRecipe(dressingNode.id, {
    provider: 'comfyui',
    size: '1024x1024',
    prompt: 'Dress the neutral pixel-art walking template with the exact character appearance, colors, outfit, and proportions from the reference image.',
    referenceMode: 'templateAppearance',
    pipeline: 'qwenTemplate'
  });
  scope.connect(neutralTpl, dressingNode.id, { targetPortId: 'template', artifactSlotKeys: ['primary'] });
  scope.connect(appearanceSource.id, dressingNode.id, { targetPortId: 'appearance', artifactSlotKeys: ['primary'] });

  const h3Appearance = addTransform('frameAdjust', 'H3 Appearance Input (384x512)', 880, 300, {
    crop: { x: 0, y: 0, width: 384, height: 512 },
    resize: { width: 384, height: 512 },
    cell: { width: 384, height: 512 },
    offset: { x: 0, y: 8 },
    sampling: 'nearest'
  });
  scope.connect(dressingNode.id, h3Appearance, { artifactSlotKeys: ['primary'] });

  const directions: readonly {
    readonly id: 'down' | 'left' | 'up';
    readonly label: string;
    readonly sourceRow: number;
    readonly y: number;
    readonly prompt: string;
  }[] = [
    { id: 'down', label: 'DOWN', sourceRow: 0, y: -260, prompt: RMVA_H3_E2E_DEFAULT_PROMPTS.down },
    { id: 'left', label: 'LEFT', sourceRow: 1, y: 0, prompt: RMVA_H3_E2E_DEFAULT_PROMPTS.left },
    { id: 'up', label: 'UP', sourceRow: 3, y: 560, prompt: RMVA_H3_E2E_DEFAULT_PROMPTS.up }
  ];

  const gridNodeIds: Record<'down' | 'left' | 'up', string> = { down: '', left: '', up: '' };

  for (const dir of directions) {
    const tplPrep = addTransform('frameAdjust', `Template Row · ${dir.label}`, 580, dir.y, {
      crop: { x: 0, y: dir.sourceRow * 64, width: 144, height: 64 },
      resize: { width: 144, height: 64 },
      cell: { width: 640, height: 640 },
      offset: { x: 0, y: 0 },
      sampling: 'nearest'
    });
    scope.connect(templateNode.id, tplPrep, { artifactSlotKeys: ['primary'] });

    const promptCreated = scope.createTextSource(dir.prompt, `Prompt · ${dir.label}`, at(880, dir.y - 90));
    const promptNodeId = promptCreated.status === 'created' ? promptCreated.address.nodeId : '';

    const h3Node = scope.addGenerationNode(`H3 Walking (INT8) · ${dir.label}`, at(1180, dir.y));
    h3Node.labelIsDefault = false;
    scope.setGenerationRecipe(h3Node.id, {
      provider: 'comfyui',
      size: '1024x1024',
      prompt: '',
      referenceMode: 'templateAppearance',
      pipeline: 'h3Walking',
      h3Quantization: 'int8'
    });
    h3Node.promptBinding = { portId: 'prompt', required: true };
    scope.connect(tplPrep, h3Node.id, { targetPortId: 'template', artifactSlotKeys: ['primary'] });
    scope.connect(h3Appearance, h3Node.id, { targetPortId: 'appearance', artifactSlotKeys: ['primary'] });
    if (promptNodeId) {
      scope.connect(promptNodeId, h3Node.id, { targetPortId: 'prompt', artifactSlotKeys: ['primary'] });
    }

    const chromaNode = addTransform('chromaKey', `Auto-Corner Chroma Key · ${dir.label}`, 1500, dir.y, {
      keyColor: RMVA_H3_E2E_DEFAULTS.chromaKey.keyColor,
      tolerance: RMVA_H3_E2E_DEFAULTS.chromaKey.tolerance,
      smoothness: RMVA_H3_E2E_DEFAULTS.chromaKey.smoothness,
      spill: RMVA_H3_E2E_DEFAULTS.chromaKey.spill
    });
    scope.connect(h3Node.id, chromaNode, { artifactSlotKeys: ['primary'] });

    const gridNode = addTransform('gridExtract', `Slice 3 Frames · ${dir.label}`, 1800, dir.y, {
      frameWidth: 384,
      frameHeight: 512,
      frameCount: 3,
      startFrame: 0,
      outputMode: 'files'
    });
    scope.connect(chromaNode, gridNode, { artifactSlotKeys: ['primary'] });
    gridNodeIds[dir.id] = gridNode;
  }

  const normalizeId = addTransform(
    'walkingNormalize',
    'Normalize 4-Dir 64x64 (bbox + box + right mirror)',
    2120,
    80,
    { ...RMVA_H3_E2E_DEFAULTS.walkingNormalize }
  );
  const orderedSourceDirs: readonly ('down' | 'left' | 'up')[] = ['down', 'left', 'up'];
  orderedSourceDirs.forEach((dirId, dirIdx) => {
    for (const frameIdx of [0, 1, 2] as const) {
      scope.connect(gridNodeIds[dirId], normalizeId, {
        targetPortId: 'frames',
        artifactSlotKeys: [`frame:${frameIdx}`],
        targetOrder: dirIdx * 3 + frameIdx
      });
    }
  });

  const composeId = addTransform('composeSpriteSheet', 'Compose 3x4 Walk Sheet (192x256)', 2460, 80, {
    ...RMVA_H3_E2E_DEFAULTS.composeSpriteSheet
  });
  const allDirs: readonly ('down' | 'left' | 'right' | 'up')[] = ['down', 'left', 'right', 'up'];
  allDirs.forEach((dirId, rowIdx) => {
    for (const colIdx of [0, 1, 2] as const) {
      scope.connect(normalizeId, composeId, {
        targetPortId: 'input',
        artifactSlotKeys: [`${dirId}:${colIdx}`],
        targetOrder: rowIdx * 3 + colIdx
      });
    }
    const gifId = addTransform('gifCompose', `Preview GIF · ${dirId.toUpperCase()}`, 2460, 260 + rowIdx * 130, {
      delayMs: RMVA_H3_E2E_DEFAULTS.gifPreview.delayMs,
      sequence: [...RMVA_H3_E2E_DEFAULTS.gifPreview.sequence]
    });
    for (const colIdx of [0, 1, 2] as const) {
      scope.connect(normalizeId, gifId, {
        targetPortId: 'input',
        artifactSlotKeys: [`${dirId}:${colIdx}`],
        targetOrder: colIdx
      });
    }
  });

  const outputId = addTransform('outputImage', '$character-4dir-walk.png', 2780, 80);
  scope.connect(composeId, outputId, {
    sourcePortId: 'output',
    targetPortId: 'input',
    artifactSlotKeys: ['primary']
  });

  return { status: 'inserted', nodeId: appearanceSource.id };
};
