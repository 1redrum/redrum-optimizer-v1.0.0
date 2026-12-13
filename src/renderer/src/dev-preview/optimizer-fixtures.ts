/**
 * Sample data for the Optimizer page in the browser-only product preview.
 *
 * The preview deliberately cannot reach Electron, so the real catalogue — which
 * lives in the main process behind IPC — is unavailable. These fixtures build it
 * from the shared catalogue module instead, which is pure data and imports
 * nothing from `main`, and then invent plausible machine states for it.
 *
 * The states are seeded from the tweak id rather than randomised, so the preview
 * looks the same on every reload and a screenshot means something.
 */

import { ALL_TWEAKS, OMITTED, TWEAKS_BY_ID } from '@shared/tweaks/catalog'
import { MAPPED_TOOLS } from '@shared/tweaks/tools-mapping'
import { resolvePreset, type PresetName } from '@shared/tweaks/presets'
import { MAPPED_TOOL_IDS } from '@shared/tweaks/tools-mapping'
import type { Tweak, TweakAction, TweakState } from '@shared/tweaks/types'
import type { LicenseReport } from '@shared/license'

/**
 * Mirrors `describeAction` in `main/ipc/tweaks.ipc.ts` in shape but not in
 * detail: the preview only needs something readable in the disclosure, and
 * duplicating the full switch here would be a second copy to keep in step.
 */
function describe(action: TweakAction): string {
  if ('key' in action && 'name' in action) return `Set ${action.key}\\${action.name}`
  if (action.kind === 'service-start') return `Reconfigure the ${action.name} service`
  if (action.kind === 'appx-remove') return `Uninstall ${action.pattern}`
  if (action.kind === 'windows-feature') return `Disable the ${action.name} Windows feature`
  if (action.kind === 'dns-servers')
    return action.ipv4.length ? `Set DNS to ${action.ipv4.join(', ')}` : 'Reset DNS to DHCP'
  return `Apply a ${action.kind} change`
}

export const previewTweaks: Tweak[] = ALL_TWEAKS.map((tweak) => ({
  id: tweak.id,
  group: tweak.group,
  risk: tweak.risk,
  labelKey: tweak.labelKey,
  descriptionKey: tweak.descriptionKey,
  requiresAdmin: tweak.requiresAdmin,
  requiresReboot: tweak.requiresReboot === true,
  excludeFromPresets: tweak.excludeFromPresets === true,
  changes: tweak.actions.map(describe)
}))

/** Stable per-id hash, so the preview is identical on every reload. */
function hash(id: string): number {
  let value = 0
  for (const char of id) value = (value * 31 + char.charCodeAt(0)) % 997
  return value
}

/**
 * A spread that exercises every state the row can render, including the two
 * that are easy to forget: unknown, and unknown *with* a reason.
 */
export const previewStates: TweakState[] = ALL_TWEAKS.map((tweak) => {
  const bucket = hash(tweak.id) % 10
  if (bucket === 0)
    return { id: tweak.id, applied: null, error: 'Requested registry access is not allowed.' }
  if (bucket === 1) return { id: tweak.id, applied: null }
  if (bucket === 2) return { id: tweak.id, applied: 'partial' }
  if (bucket < 6) return { id: tweak.id, applied: true }
  return { id: tweak.id, applied: false }
})

export const previewLicense: LicenseReport = {
  windows: {
    name: 'Windows(R), Professional edition',
    state: 'licensed',
    rawStatus: 1,
    channel: 'retail',
    partialKey: 'XXXXX',
    graceDaysRemaining: null,
    statusReason: null
  },
  office: [
    {
      name: 'Office 16, Office16ProPlusVL_KMS_Client edition',
      state: 'grace',
      rawStatus: 2,
      channel: 'volume',
      partialKey: 'YYYYY',
      graceDaysRemaining: 23,
      statusReason: null
    }
  ],
  checkedAt: new Date().toISOString()
}

/**
 * Preview reads for the Optimizer.
 *
 * `tweaksApply` is deliberately absent. The preview bridge throws
 * "operation is not simulated" for anything missing, which is exactly the right
 * behaviour here: a preview that pretended to apply 60 registry changes would be
 * lying about the one thing this page must never be ambiguous about.
 */
export const optimizerReads: Record<string, (...args: any[]) => unknown> = {
  tweaksList: () => ({
    tweaks: previewTweaks,
    mappedTools: MAPPED_TOOLS,
    omitted: OMITTED,
    // Not elevated, so the page shows its elevation notice and the blocked rows
    // — the harder of the two states to get right, and the one a reviewer wants
    // to see.
    elevated: false
  }),
  tweaksScan: () => previewStates,
  tweaksPlan: (ids: string[]) => {
    const tweaks = ids.map((id) => TWEAKS_BY_ID.get(id)).filter((t) => t !== undefined)
    const rank = { low: 0, medium: 1, high: 2, irreversible: 3 }
    const order = [...tweaks].sort((a, b) => rank[a!.risk] - rank[b!.risk])
    return {
      order: order.map((t) => t!.id),
      restorePoint: tweaks.some((t) => t!.risk !== 'low'),
      rebootAfter: tweaks.some((t) => t!.requiresReboot === true),
      blockedForElevation: tweaks.filter((t) => t!.requiresAdmin).map((t) => t!.id),
      conflicts: [],
      unknown: [],
      risks: tweaks.reduce<Record<string, number>>((acc, t) => {
        acc[t!.risk] = (acc[t!.risk] ?? 0) + 1
        return acc
      }, {})
    }
  },
  tweaksPreset: (name: PresetName) => resolvePreset(name, TWEAKS_BY_ID, OMITTED, MAPPED_TOOL_IDS),
  licenseStatus: () => previewLicense,
  licenseOpenActivation: () => undefined
}
