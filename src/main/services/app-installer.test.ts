import { describe, it, expect, vi } from 'vitest'

vi.mock('./elevation', () => ({ isAdmin: () => false }))

import {
  resolveInstallPlan,
  installRemedies,
  isWingetInstallOk,
  isFinalWingetInstallFailure,
  describeWingetInstallFailure,
  chocoInstallSucceeded,
  lastMeaningfulLine
} from './app-installer'
import { isValidAppIdForSource } from './software-updater'
import { APP_CATALOG } from '../../shared/tweaks/apps-catalog'

const BOTH = { winget: true, choco: true }
const WINGET_ONLY = { winget: true, choco: false }
const CHOCO_ONLY = { winget: false, choco: true }
const NEITHER = { winget: false, choco: false }

// Real catalogue entries, so the plan is checked against the data that ships:
//   Brave   — both managers
//   Ryzen   — choco only (no winget id in the v1.0.1 catalogue)
//   Harmonoid — winget only

describe('resolveInstallPlan', () => {
  it('prefers winget when both managers can install the app', () => {
    const { items, skipped } = resolveInstallPlan(['Brave'], 'auto', BOTH)
    expect(skipped).toEqual([])
    expect(items).toEqual([
      { appId: 'Brave', name: 'Brave', manager: 'winget', packageId: 'Brave.Brave' }
    ])
  })

  it('falls back to choco when winget is not installed', () => {
    const { items } = resolveInstallPlan(['Brave'], 'auto', CHOCO_ONLY)
    expect(items).toEqual([{ appId: 'Brave', name: 'Brave', manager: 'choco', packageId: 'brave' }])
  })

  it('falls back per app when the catalogue has no winget id', () => {
    const { items, skipped } = resolveInstallPlan(['Ryzen'], 'auto', BOTH)
    expect(skipped).toEqual([])
    expect(items).toEqual([
      {
        appId: 'Ryzen',
        name: 'Ryzen Chipset',
        manager: 'choco',
        packageId: 'amd-ryzen-chipset'
      }
    ])
  })

  it('honours an explicit manager instead of falling back', () => {
    const { items, skipped } = resolveInstallPlan(['Ryzen'], 'winget', BOTH)
    expect(items).toEqual([])
    expect(skipped).toEqual([{ appId: 'Ryzen', name: 'Ryzen Chipset', reason: 'no-package' }])
  })

  it('separates "no package" from "manager not installed"', () => {
    // Harmonoid has only a winget id, so with winget missing the manager is
    // the thing to fix — the user can install winget, but no choco package
    // will ever exist for it.
    const noManager = resolveInstallPlan(['Harmonoid'], 'auto', CHOCO_ONLY)
    expect(noManager.skipped).toEqual([
      { appId: 'Harmonoid', name: 'Harmonoid', reason: 'manager-unavailable' }
    ])

    const noPackage = resolveInstallPlan(['Harmonoid'], 'choco', BOTH)
    expect(noPackage.skipped).toEqual([
      { appId: 'Harmonoid', name: 'Harmonoid', reason: 'no-package' }
    ])
  })

  it('reports an unknown catalogue id rather than guessing', () => {
    const { items, skipped } = resolveInstallPlan(['NotAnApp'], 'auto', BOTH)
    expect(items).toEqual([])
    expect(skipped).toEqual([{ appId: 'NotAnApp', name: 'NotAnApp', reason: 'unknown-app' }])
  })

  it('skips everything when no manager is installed', () => {
    const { items, skipped } = resolveInstallPlan(['Brave', 'Ryzen'], 'auto', NEITHER)
    expect(items).toEqual([])
    expect(skipped.map((s) => s.reason)).toEqual(['manager-unavailable', 'manager-unavailable'])
  })

  it('keeps the requested order and drops duplicates', () => {
    const { items } = resolveInstallPlan(['Ryzen', 'Brave', 'Ryzen'], 'auto', BOTH)
    expect(items.map((i) => i.appId)).toEqual(['Ryzen', 'Brave'])
  })

  it('accounts for every app in the catalogue', () => {
    // The guard that matters: with both managers present, an app is either
    // installable or skipped for a stated reason. Nothing falls between.
    const ids = APP_CATALOG.map((a) => a.id)
    const { items, skipped } = resolveInstallPlan(ids, 'auto', BOTH)
    expect(items.length + skipped.length).toBe(ids.length)
    // Every skip is "the catalogue has no id here", because both managers are up.
    expect([...new Set(skipped.map((s) => s.reason))]).toEqual(skipped.length ? ['no-package'] : [])
  })

  it('emits no package id either manager would reject', () => {
    const { items } = resolveInstallPlan(
      APP_CATALOG.map((a) => a.id),
      'auto',
      BOTH
    )
    expect(items.length).toBeGreaterThan(300)
    for (const item of items) {
      expect(isValidAppIdForSource(item.packageId, item.manager)).toBe(true)
    }
  })

  it('never emits a package id its manager would reject', () => {
    const { items } = resolveInstallPlan(['Brave', 'Ryzen', 'Harmonoid'], 'auto', WINGET_ONLY)
    for (const item of items) {
      expect(item.packageId).not.toMatch(/^-/)
      expect(item.packageId.length).toBeGreaterThan(0)
    }
  })
})

describe('installRemedies', () => {
  it('quotes the winget id, which can contain "+"', () => {
    expect(installRemedies('winget', 'Notepad++.Notepad++')).toEqual([
      'winget install --id "Notepad++.Notepad++" --exact'
    ])
  })

  it('gives the choco command for a choco package', () => {
    expect(installRemedies('choco', 'amd-ryzen-chipset')).toEqual([
      'choco install amd-ryzen-chipset -y'
    ])
  })

  it('offers nothing for an id the manager would reject', () => {
    // A command built from this would be pasted into a shell by a trusting user.
    expect(installRemedies('choco', 'evil; rm -rf /')).toEqual([])
    expect(installRemedies('winget', '--uninstall-everything')).toEqual([])
  })
})

describe('isWingetInstallOk', () => {
  it('treats a plain success as success', () => {
    expect(isWingetInstallOk(0)).toBe(true)
  })

  it('treats "already installed" as the end state the user asked for', () => {
    expect(isWingetInstallOk(0x8a150061 | 0)).toBe(true)
  })

  it('treats a pending reboot as success', () => {
    expect(isWingetInstallOk(0x8a150109 | 0)).toBe(true)
    expect(isWingetInstallOk(0x8a15010b | 0)).toBe(true)
  })

  it('rejects a real failure and a missing code', () => {
    expect(isWingetInstallOk(0x8a150014 | 0)).toBe(false)
    expect(isWingetInstallOk(undefined)).toBe(false)
  })
})

describe('isFinalWingetInstallFailure', () => {
  it('knows a retry cannot find a package that does not exist', () => {
    expect(isFinalWingetInstallFailure(0x8a150014 | 0)).toBe(true)
  })

  it('lets an unknown code through to the retry path', () => {
    expect(isFinalWingetInstallFailure(0x8a150019 | 0)).toBe(false)
    expect(isFinalWingetInstallFailure(undefined)).toBe(false)
  })
})

describe('describeWingetInstallFailure', () => {
  it('prefers the known message for a known code', () => {
    expect(describeWingetInstallFailure(0x8a150014 | 0, 'noise\nmore noise')).toBe(
      'Package not found in the winget sources'
    )
  })

  it('falls back to the last line that says something', () => {
    expect(describeWingetInstallFailure(undefined, 'step one\nInstaller failed\n\n  \n')).toBe(
      'Installer failed'
    )
  })

  it('has something to say when the output is empty', () => {
    expect(describeWingetInstallFailure(undefined, '')).toBe('Install failed')
  })
})

describe('chocoInstallSucceeded', () => {
  it('reads choco’s own success line', () => {
    expect(chocoInstallSucceeded('Chocolatey installed 1/1 packages.')).toBe(true)
    expect(chocoInstallSucceeded(' The install of brave was successful.')).toBe(true)
  })

  it('counts an already-installed package as installed', () => {
    expect(chocoInstallSucceeded('brave v1.0 already installed.')).toBe(true)
  })

  it('reads the failure line even when a success word appears earlier', () => {
    const output = [
      'The install of brave was attempted',
      'Chocolatey installed 0/1 packages. 1 packages failed.'
    ].join('\n')
    expect(chocoInstallSucceeded(output)).toBe(false)
  })

  it('rejects a package choco could not find', () => {
    expect(
      chocoInstallSucceeded('brave not installed. The package was not found with the source(s)')
    ).toBe(false)
  })

  it('ignores ANSI colour codes around the success line', () => {
    expect(chocoInstallSucceeded('\x1B[32mChocolatey installed 1/1 packages.\x1B[0m')).toBe(true)
  })
})

describe('lastMeaningfulLine', () => {
  it('skips trailing blank lines', () => {
    expect(lastMeaningfulLine('first\nsecond\n\n   \n', 'fallback')).toBe('second')
  })

  it('truncates a wall of text', () => {
    const long = 'x'.repeat(500)
    const result = lastMeaningfulLine(long, 'fallback')
    expect(result).toHaveLength(201)
    expect(result.endsWith('…')).toBe(true)
  })

  it('uses the fallback for empty output', () => {
    expect(lastMeaningfulLine('   \n\n', 'fallback')).toBe('fallback')
  })
})

describe('choco success and failure patterns do not overlap', () => {
  it('reads the line choco prints when an install fails outright', () => {
    // The two lists are matched against the same text, so a phrase in both
    // would make every success read as a failure. This is the guard.
    expect(chocoInstallSucceeded('The install of brave was not successful.')).toBe(false)
    expect(chocoInstallSucceeded('The install of brave was successful.')).toBe(true)
  })

  it('is not fooled by choco’s "0 failures" summary on a good run', () => {
    expect(chocoInstallSucceeded('Chocolatey installed 1/1 packages.\n 0 failures reported.')).toBe(
      true
    )
  })
})
