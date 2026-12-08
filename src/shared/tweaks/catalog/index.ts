/**
 * The whole ported catalogue, assembled.
 *
 * Every tweak v1.0.1 offered resolves to exactly one of three outcomes, and
 * `coverage.test.ts` asserts that the union covers its source with nothing left
 * over:
 *
 *  1. a `TweakDef` here — 125 of them;
 *  2. an entry in `tools-mapping.ts`, because v1.0.0 already does it properly — 7;
 *  3. a package merged into the existing Debloater catalogue — the `msapps`,
 *     `thirdparty` and `extensions` bundles, which become individually
 *     selectable packages rather than three all-or-nothing switches.
 *
 * Plus one deliberate omission, recorded in `OMITTED` below.
 */

import type { TweakDef } from '../types'
import { REGISTRY_TWEAKS } from './registry'
import { APPX_TWEAKS } from './appx'
import { FEATURE_TWEAKS } from './features'
import { SERVICE_TWEAKS } from './services'
import { POWER_TWEAKS } from './power'
import { NETWORK_TWEAKS, DNS_AUTOMATIC } from './network'
import { SYSTEM_TWEAKS } from './system'

export const ALL_TWEAKS: TweakDef[] = [
  ...REGISTRY_TWEAKS,
  ...APPX_TWEAKS,
  ...FEATURE_TWEAKS,
  ...SERVICE_TWEAKS,
  ...POWER_TWEAKS,
  ...NETWORK_TWEAKS,
  DNS_AUTOMATIC,
  ...SYSTEM_TWEAKS
]

export const TWEAKS_BY_ID: ReadonlyMap<string, TweakDef> = new Map(
  ALL_TWEAKS.map((tweak) => [tweak.id, tweak])
)

/**
 * v1.0.1 ids that are intentionally absent, with the reason. Kept as data so an
 * imported v1.0.1 configuration can tell the user precisely what was dropped
 * instead of silently ignoring a key.
 */
export const OMITTED: Record<string, string> = {
  installmas:
    'Runs Microsoft Activation Scripts, which bypasses Windows and Office licence activation.'
}

/** v1.0.1 bundles that became individually selectable packages in the Debloater. */
export const MERGED_INTO_DEBLOATER = ['msapps', 'thirdparty', 'extensions'] as const
