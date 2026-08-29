/**
 * RMVA rich node: Get on/off Vehicle.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce `noParamCoalescer`).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_GET_ON_OFF_VEHICLE_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaGetOnOffVehicleNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_GET_ON_OFF_VEHICLE_NODE_TYPE,
    'Get on/off Vehicle',
    'RPG Maker "Get on/off Vehicle" (board or leave the vehicle the player is standing on).'
  )(editor);
}