/**
 * Power plans and hibernation, ported from redrum-optimizer-v1.0.1.
 *
 * v1.0.1 wrapped each plan in PowerShell that checks `powercfg -list` for the
 * scheme GUID, duplicates it when absent, falls back to
 * `powercfg -RestoreDefaultSchemes` when the duplicate fails, and only then
 * calls `-setactive`. All of that is the engine's job here: the catalogue just
 * names the GUID, and `power-scheme` handles "not present yet" the same way for
 * every plan instead of repeating the dance three times.
 *
 * Ultimate Performance in particular is hidden on consumer Windows and has to be
 * duplicated from its well-known GUID before it can be selected at all.
 */

import type { TweakDef } from '../types'

/**
 * Windows' built-in scheme GUIDs. Stable across releases — they are the same
 * values `powercfg /list` prints on every Windows 10 and 11 install.
 */
export const POWER_SCHEMES = {
  balanced: '381b4222-f694-41f0-9685-ff5bb260df2e',
  highPerformance: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c',
  /** Not listed by default on consumer SKUs; must be duplicated before use. */
  ultimatePerformance: 'e9a42b02-d5df-448d-aa00-03f14749eb61'
} as const

export const POWER_TWEAKS: TweakDef[] = [
  {
    id: 'balanced',
    group: 'performance',
    risk: 'low',
    labelKey: 'tweaks.balanced.label',
    descriptionKey: 'tweaks.balanced.description',
    requiresAdmin: true,
    exclusiveGroup: 'power-plan',
    actions: [{ kind: 'power-scheme', guid: POWER_SCHEMES.balanced }]
  },
  {
    id: 'highperformance',
    group: 'performance',
    risk: 'medium',
    labelKey: 'tweaks.highperformance.label',
    descriptionKey: 'tweaks.highperformance.description',
    requiresAdmin: true,
    exclusiveGroup: 'power-plan',
    actions: [{ kind: 'power-scheme', guid: POWER_SCHEMES.highPerformance }]
  },
  {
    id: 'ultimateperformance',
    group: 'performance',
    risk: 'medium',
    labelKey: 'tweaks.ultimateperformance.label',
    descriptionKey: 'tweaks.ultimateperformance.description',
    requiresAdmin: true,
    exclusiveGroup: 'power-plan',
    actions: [{ kind: 'power-scheme', guid: POWER_SCHEMES.ultimatePerformance }]
  },
  {
    id: 'disablehibernation',
    group: 'performance',
    risk: 'medium',
    labelKey: 'tweaks.disablehibernation.label',
    /**
     * `powercfg /h off` also removes hiberfil.sys and, with it, Fast Startup —
     * which is why v1.0.1 offers `faststartup` separately. Worth saying out loud
     * in the description: users turn this on for the disk space and are then
     * surprised that cold boots got slower.
     */
    descriptionKey: 'tweaks.disablehibernation.description',
    requiresAdmin: true,
    actions: [{ kind: 'hibernate', enabled: false }]
  }
]
