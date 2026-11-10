import type { ModelContribution } from '@core/modelManagement/contracts';

/**
 * H3 walking-video settings owned by the RMVA template plugin.
 *
 * The nodes these requirements name run through the editor's host services;
 * only the contribution and its settings surface belong to this plugin. Keeping
 * the declaration here means switching to a project of another template
 * unregisters the plugin and removes these entries from model settings.
 */
export const H3_MODEL_CONTRIBUTIONS: readonly ModelContribution[] = [
  { id: 'walking.h3.comfyui', groupId: 'walking.h3', groupLabel: 'H3', label: 'ComfyUI · INT8', capability: 'walking-video', connection: 'comfyui', provider: 'comfyui', model: 'H3', execution: 'available',
    requiredFiles: ['minimax_h3_ref2va_pruned_int8_convrot.safetensors', 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors', 'minimax_h3_video_vae_int8_convrot.safetensors', 'minimax_h3_audio_vae_fp32.safetensors'],
    requiredNodes: ['MiniMaxH3ReferenceToVideo', 'EmptyMiniMaxH3LatentAV', 'UNETLoader', 'CLIPLoader', 'VAELoader', 'KSampler', 'ImageBatch', 'RepeatImageBatch', 'ImageFromBatch', 'ImageStitch'] },
  { id: 'walking.h3.official', groupId: 'walking.h3', groupLabel: 'H3', label: 'MiniMax API', capability: 'walking-video', connection: 'official-api', provider: 'minimax', model: 'MiniMax-H3', execution: 'not-integrated', documentationUrl: 'https://platform.minimax.io/docs/api-reference/video-generation-v2-create' },
  { id: 'walking.h3.comfyui.int4', groupId: 'walking.h3', groupLabel: 'H3', label: 'ComfyUI · INT4', capability: 'walking-video', connection: 'comfyui', provider: 'comfyui', model: 'H3 INT4', execution: 'available',
    requiredFiles: ['minimaxH3INT4Convrot_ref2vPrunedInt4.safetensors', 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors', 'minimax_h3_video_vae_int8_convrot.safetensors', 'minimax_h3_audio_vae_fp32.safetensors'],
    requiredNodes: ['MiniMaxH3ReferenceToVideo', 'EmptyMiniMaxH3LatentAV', 'UNETLoader', 'CLIPLoader', 'VAELoader', 'KSampler', 'ImageBatch', 'RepeatImageBatch', 'ImageFromBatch', 'ImageStitch'] },
];
