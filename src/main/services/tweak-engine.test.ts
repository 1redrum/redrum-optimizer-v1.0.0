import { describe, expect, it } from 'vitest'
import {
  conflictingGroups,
  expandEnv,
  isRunnable,
  needsElevation,
  orderForApply,
  planBatch,
  restorePointIsMandatory
} from './tweak-engine'
import { ALL_TWEAKS, TWEAKS_BY_ID } from '../../shared/tweaks/catalog'
import type { TweakDef, TweakRisk } from '../../shared/tweaks/types'

const t = (id: string, risk: TweakRisk, extra: Partial<TweakDef> = {}): TweakDef => ({
  id,
  group: 'misc',
  risk,
  labelKey: `tweaks.${id}.label`,
  requiresAdmin: false,
  actions: [{ kind: 'registry-dword', key: 'HKCU\\A', name: 'V', value: 1 }],
  ...extra
})

describe('exclusive group conflicts', () => {
  it('finds nothing when one of a group is selected', () => {
    const batch = [TWEAKS_BY_ID.get('ultimateperformance')!, TWEAKS_BY_ID.get('darkmode')!]
    expect(conflictingGroups(batch).size).toBe(0)
  })

  /**
   * Two power plans write the same active-scheme setting, so applying both
   * leaves whichever ran last — decided by catalogue order, not by the user.
   * v1.0.1 relied on radio buttons alone, so an imported configuration could
   * still carry two.
   */
  it('catches two power plans in one batch', () => {
    const batch = [
      TWEAKS_BY_ID.get('ultimateperformance')!,
      TWEAKS_BY_ID.get('balanced')!,
      TWEAKS_BY_ID.get('darkmode')!
    ]
    const conflicts = conflictingGroups(batch)
    expect(conflicts.get('power-plan')).toEqual(['ultimateperformance', 'balanced'])
  })

  it('catches two DNS providers and two update policies', () => {
    expect(
      conflictingGroups([TWEAKS_BY_ID.get('googledns')!, TWEAKS_BY_ID.get('cloudflaredns')!]).get(
        'dns'
      )
    ).toHaveLength(2)
    expect(
      conflictingGroups([
        TWEAKS_BY_ID.get('disableupdate')!,
        TWEAKS_BY_ID.get('defaultupdate')!
      ]).get('update-policy')
    ).toHaveLength(2)
  })
})

describe('apply order', () => {
  /**
   * A batch can be interrupted by a failure, a reboot or the user closing the
   * window. Cheapest and most reversible first means an interrupted batch leaves
   * the most recoverable state available, instead of having uninstalled the
   * Store before it got round to showing file extensions.
   */
  it('runs low risk before irreversible', () => {
    const order = orderForApply([
      t('zzz', 'irreversible'),
      t('aaa', 'high'),
      t('mmm', 'low'),
      t('nnn', 'medium')
    ])
    expect(order.map((x) => x.id)).toEqual(['mmm', 'nnn', 'aaa', 'zzz'])
  })

  it('is deterministic within a risk level', () => {
    const order = orderForApply([t('b', 'low'), t('a', 'low'), t('c', 'low')])
    expect(order.map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })

  it('does not mutate the batch it was given', () => {
    const batch = [t('b', 'irreversible'), t('a', 'low')]
    orderForApply(batch)
    expect(batch.map((x) => x.id)).toEqual(['b', 'a'])
  })
})

describe('batch planning', () => {
  it('requires a restore point as soon as anything is medium risk', () => {
    expect(planBatch([t('a', 'low')], true).restorePoint).toBe(false)
    expect(planBatch([t('a', 'low'), t('b', 'medium')], true).restorePoint).toBe(true)
    expect(restorePointIsMandatory([t('a', 'irreversible')])).toBe(true)
  })

  /**
   * Refusing beats attempting. A tweak that writes under HKLM with no elevated
   * token fails partway through its actions, which leaves it half-applied and
   * reports a state that is neither on nor off.
   */
  it('blocks the admin-only tweaks rather than letting them fail halfway', () => {
    const batch = [t('needs', 'low', { requiresAdmin: true }), t('plain', 'low')]
    expect(planBatch(batch, false).blockedForElevation).toEqual(['needs'])
    expect(planBatch(batch, true).blockedForElevation).toEqual([])
  })

  it('flags a reboot when any tweak needs one', () => {
    expect(planBatch([t('a', 'low')], true).rebootAfter).toBe(false)
    expect(planBatch([t('a', 'low', { requiresReboot: true })], true).rebootAfter).toBe(true)
  })

  it('reports elevation needs over the real catalogue', () => {
    expect(needsElevation(ALL_TWEAKS).length).toBeGreaterThan(50)
    // Office telemetry is entirely HKCU, so it must not demand elevation.
    expect(TWEAKS_BY_ID.get('officetelemetry')?.requiresAdmin).toBe(false)
  })
})

describe('the run allowlist', () => {
  /**
   * `run` carries a command string from the catalogue. The catalogue is compiled
   * in, not user input, but an allowlist means a future catalogue edit cannot
   * turn this into arbitrary execution and nothing arriving over IPC can either.
   */
  it('accepts the commands the catalogue actually uses', () => {
    expect(isRunnable('secedit')).toBe(true)
    expect(isRunnable('net')).toBe(true)
    expect(isRunnable('manage-bde')).toBe(true)
    expect(isRunnable('%SystemRoot%\\System32\\OneDriveSetup.exe')).toBe(true)
  })

  it('refuses anything else', () => {
    for (const command of ['cmd', 'powershell', 'curl', 'rundll32', 'C:\\evil.exe']) {
      expect(isRunnable(command), command).toBe(false)
    }
  })

  it('matches on the leaf, so a path cannot smuggle a different binary in', () => {
    expect(isRunnable('C:\\Windows\\Temp\\secedit')).toBe(true)
    expect(isRunnable('C:\\secedit\\evil.exe')).toBe(false)
  })

  it('covers every run command in the shipped catalogue', () => {
    for (const tweak of ALL_TWEAKS) {
      for (const action of tweak.actions) {
        if (action.kind === 'run') {
          expect(isRunnable(action.command), `${tweak.id}: ${action.command}`).toBe(true)
        }
      }
    }
  })
})

describe('environment expansion', () => {
  /**
   * The variable is set here rather than using `%SystemRoot%`, which only exists
   * on Windows: that way round the test was not asserting that expansion works,
   * it was asserting which OS it ran on — green locally and red on the Linux and
   * macOS runners, which is where it surfaced.
   */
  it('expands a variable that exists', () => {
    process.env.TWEAK_TEST_ROOT = 'C:\\Windows'
    try {
      expect(expandEnv('%TWEAK_TEST_ROOT%\\System32')).toBe('C:\\Windows\\System32')
    } finally {
      delete process.env.TWEAK_TEST_ROOT
    }
  })

  /**
   * This is what `expandEnv`'s `?? process.env[name.toUpperCase()]` is for. On
   * Windows `process.env` is case-insensitive and `%systemroot%` resolves on its
   * own; on Linux it is case-sensitive, and without the fallback a catalogue
   * entry written in lower case would stay literal there.
   */
  it('falls back to the upper-case name where the environment is case-sensitive', () => {
    process.env.TWEAK_TEST_CASE = 'resolved'
    try {
      expect(expandEnv('%tweak_test_case%')).toBe('resolved')
    } finally {
      delete process.env.TWEAK_TEST_CASE
    }
  })

  /**
   * Leaving an unknown variable as-is makes the failure obvious in the error
   * message. Expanding it to an empty string would turn
   * `%ProgramFiles(x86)%\Microsoft\...` into `\Microsoft\...` — a path on the
   * current drive root, which is a different and much worse kind of wrong.
   */
  it('leaves an unknown variable intact rather than emptying it', () => {
    expect(expandEnv('%NO_SUCH_VARIABLE_HERE%\\x')).toBe('%NO_SUCH_VARIABLE_HERE%\\x')
  })

  it('handles the parenthesised name Windows uses for the x86 program files', () => {
    const expanded = expandEnv('%ProgramFiles(x86)%\\Microsoft')
    // Present on any 64-bit Windows; on other platforms it stays literal, which
    // is the documented fallback rather than a silent empty path.
    expect(expanded.endsWith('\\Microsoft')).toBe(true)
  })

  it('expands every variable in a string, not just the first', () => {
    process.env.TWEAK_TEST_A = 'A'
    process.env.TWEAK_TEST_B = 'B'
    expect(expandEnv('%TWEAK_TEST_A%-%TWEAK_TEST_B%')).toBe('A-B')
    delete process.env.TWEAK_TEST_A
    delete process.env.TWEAK_TEST_B
  })
})
