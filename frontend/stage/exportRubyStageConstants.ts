export type StagePointLike =
  | readonly [number, number]
  | { readonly x: number; readonly y: number };

export interface StageEntityLike {
  readonly id: string;
  readonly type?: string;
  readonly kind?: string;
  readonly name?: string;
  readonly label?: string;
  readonly points?: readonly StagePointLike[];
  readonly x?: number;
  readonly y?: number;
  readonly zoom?: number;
  readonly rect?: {
    readonly x: number;
    readonly y: number;
    readonly width?: number;
    readonly height?: number;
    readonly w?: number;
    readonly h?: number;
  };
  readonly mode?: string;
  readonly thresholdY?: number;
}

export interface StageDocumentLike {
  readonly id: string;
  readonly title?: string;
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly entities: readonly StageEntityLike[];
}

function readPoint(pt: StagePointLike): readonly [number, number] | null {
  if (Array.isArray(pt) && pt.length >= 2 && typeof pt[0] === 'number' && typeof pt[1] === 'number') {
    return [pt[0], pt[1]];
  }
  if (pt && typeof pt === 'object' && !Array.isArray(pt)) {
    const rec = pt as { x?: unknown; y?: unknown };
    if (typeof rec.x === 'number' && typeof rec.y === 'number') {
      return [rec.x, rec.y];
    }
  }
  return null;
}

function entityKind(entity: StageEntityLike): string {
  return entity.type ?? entity.kind ?? '';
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

  const entities = Array.isArray(doc.entities) ? doc.entities : [];
  const paths = entities.filter((e) => entityKind(e) === 'path' && Array.isArray(e.points));
  const anchors = entities.filter((e) => entityKind(e) === 'anchor' && typeof e.x === 'number' && typeof e.y === 'number');
  const occluders = entities.filter((e) => entityKind(e) === 'occluder' && e.rect !== undefined);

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
    const pts = (entity.points ?? [])
      .map(readPoint)
      .filter((p: readonly [number, number] | null): p is readonly [number, number] => p !== null)
      .map(([x, y]: readonly [number, number]) => `[${Math.round(x)}, ${Math.round(y)}]`)
      .join(', ');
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
    const rw = typeof r.width === 'number' ? r.width : (typeof r.w === 'number' ? r.w : 0);
    const rh = typeof r.height === 'number' ? r.height : (typeof r.h === 'number' ? r.h : 0);
    const mode = entity.mode ?? 'whenActorAboveY';
    const ty = typeof entity.thresholdY === 'number' && Number.isFinite(entity.thresholdY) ? Math.round(entity.thresholdY) : Math.round(r.y + rh);
    lines.push(
      `    :${key} => { :x => ${Math.round(r.x)}, :y => ${Math.round(r.y)}, :width => ${Math.round(rw)}, :height => ${Math.round(rh)}, :mode => :${mode}, :threshold_y => ${ty} },`
    );
  }
  lines.push('  }');
  lines.push('end');
  return lines.join('\n') + '\n';
}
