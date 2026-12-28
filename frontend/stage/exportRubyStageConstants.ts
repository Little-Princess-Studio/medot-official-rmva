export interface StageEntityLike {
  readonly id: string;
  readonly kind: string;
  readonly label?: string;
  readonly points?: readonly (readonly [number, number])[];
  readonly x?: number;
  readonly y?: number;
  readonly zoom?: number;
  readonly rect?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly mode?: string;
  readonly thresholdY?: number;
}

export interface StageDocumentLike {
  readonly id: string;
  readonly title?: string;
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly entities: readonly StageEntityLike[];
}

function toRubyConstKey(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase();
  return cleaned.length > 0 ? cleaned : 'ITEM';
}

function rubyString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export function exportRubyStageConstants(doc: StageDocumentLike): string {
  const moduleSuffix = doc.id
    .split(/[^a-zA-Z0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('') || 'Stage';

  const paths = doc.entities.filter((e) => e.kind === 'path' && Array.isArray(e.points));
  const anchors = doc.entities.filter((e) => e.kind === 'anchor' && typeof e.x === 'number' && typeof e.y === 'number');
  const occluders = doc.entities.filter((e) => e.kind === 'occluder' && e.rect !== undefined);

  const lines: string[] = [
    `# Auto-generated from .medot/stages/${doc.id}.stage.json`,
    `module MedotStage_${moduleSuffix}`,
    `  STAGE_ID = ${rubyString(doc.id)}`,
  ];

  if (doc.viewport) {
    lines.push(`  VIEWPORT = { :width => ${Math.round(doc.viewport.width)}, :height => ${Math.round(doc.viewport.height)} }`);
  }

  lines.push('  STAGE_PATHS = {');
  for (const entity of paths) {
    const key = toRubyConstKey(entity.id);
    const pts = (entity.points ?? []).map(([x, y]) => `[${Math.round(x)}, ${Math.round(y)}]`).join(', ');
    lines.push(`    :${key} => [${pts}],`);
  }
  lines.push('  }');

  lines.push('  STAGE_ANCHORS = {');
  for (const entity of anchors) {
    const key = toRubyConstKey(entity.id);
    const zoom = typeof entity.zoom === 'number' && Number.isFinite(entity.zoom) ? Number(entity.zoom.toFixed(3)) : 1;
    lines.push(`    :${key} => { :x => ${Math.round(entity.x ?? 0)}, :y => ${Math.round(entity.y ?? 0)}, :zoom => ${zoom} },`);
  }
  lines.push('  }');

  lines.push('  STAGE_OCCLUDERS = {');
  for (const entity of occluders) {
    const key = toRubyConstKey(entity.id);
    const r = entity.rect!;
    const mode = entity.mode ?? 'whenActorAboveY';
    const ty = typeof entity.thresholdY === 'number' && Number.isFinite(entity.thresholdY) ? Math.round(entity.thresholdY) : Math.round(r.y + r.height);
    lines.push(
      `    :${key} => { :x => ${Math.round(r.x)}, :y => ${Math.round(r.y)}, :width => ${Math.round(r.width)}, :height => ${Math.round(r.height)}, :mode => :${mode}, :threshold_y => ${ty} },`
    );
  }
  lines.push('  }');
  lines.push('end');
  return lines.join('\n') + '\n';
}
