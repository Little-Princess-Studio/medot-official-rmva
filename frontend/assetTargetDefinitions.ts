const AUDIO_MIME_TYPES = ['audio/ogg', 'audio/x-ms-wma', 'audio/wma', 'audio/mpeg', 'audio/wav', 'audio/x-wav'] as const;
const MUSIC_MIME_TYPES = [...AUDIO_MIME_TYPES, 'audio/midi', 'audio/x-midi'] as const;

export const GRAPHICS_TARGETS = [
  ['characters', 'Characters', 'Walking sprites (Graphics/Characters)'],
  ['faces', 'Faces', 'Dialogue portraits (Graphics/Faces)'],
  ['battlers', 'Battlers', 'Battle sprites (Graphics/Battlers)'],
  ['pictures', 'Pictures', 'Show Picture images (Graphics/Pictures)'],
  ['parallaxes', 'Parallaxes', 'Graphics/Parallaxes'],
  ['battlebacks1', 'Battlebacks1', 'Graphics/Battlebacks1'],
  ['battlebacks2', 'Battlebacks2', 'Graphics/Battlebacks2'],
  ['animations', 'Animations', 'Graphics/Animations'],
  ['system', 'System', 'Graphics/System'],
  ['titles1', 'Titles1', 'Graphics/Titles1'],
  ['titles2', 'Titles2', 'Graphics/Titles2'],
  ['tilesets', 'Tilesets', 'Graphics/Tilesets']
] as const;

export const AUDIO_TARGETS = [
  ['bgm', 'BGM', MUSIC_MIME_TYPES],
  ['bgs', 'BGS', AUDIO_MIME_TYPES],
  ['me', 'ME', MUSIC_MIME_TYPES],
  ['se', 'SE', AUDIO_MIME_TYPES]
] as const;

export const RMVA_ASSET_DIRECTORIES = [
  ...GRAPHICS_TARGETS.map(([, subfolder]) => ['Graphics', subfolder] as const),
  ...AUDIO_TARGETS.map(([, subfolder]) => ['Audio', subfolder] as const)
];

type AssetDirectoryPath<T extends readonly [string, string]> = T extends readonly [
  infer Root extends string,
  infer Subfolder extends string
]
  ? `${Root}/${Subfolder}`
  : never;

export type RmvaAssetRoot = (typeof RMVA_ASSET_DIRECTORIES)[number][0];
export type RmvaScaffoldAssetPath = AssetDirectoryPath<(typeof RMVA_ASSET_DIRECTORIES)[number]>;
export type RmvaLandingAssetPath =
  | `Graphics/${(typeof GRAPHICS_TARGETS)[number][1]}`
  | `Audio/${(typeof AUDIO_TARGETS)[number][1]}`;
