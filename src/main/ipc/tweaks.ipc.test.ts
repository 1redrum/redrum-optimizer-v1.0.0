import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }))

const { describeAction, parseUnattendInput, resolveIds, toViewModel } = await import('./tweaks.ipc')
const { ALL_TWEAKS, TWEAKS_BY_ID } = await import('../../shared/tweaks/catalog')

describe('the renderer view model', () => {
  /**
   * The renderer must never receive the action list. It is what the engine
   * executes, and handing it over would let a compromised renderer describe its
   * own registry writes — the whole reason the catalogue lives in the main
   * process.
   */
  it('carries no executable action data', () => {
    const view = toViewModel('darkmode')!
    expect(view).not.toHaveProperty('actions')
    expect(JSON.stringify(view)).not.toContain('registry-dword')
  })

  it('summarises what the tweak changes in readable terms', () => {
    const view = toViewModel('darkmode')!
    expect(view.changes.length).toBeGreaterThan(0)
    expect(view.changes[0]).toMatch(/^Set HKCU/)
  })

  it('normalises the optional flags so the UI has no undefined to handle', () => {
    const view = toViewModel('darkmode')!
    expect(typeof view.requiresReboot).toBe('boolean')
    expect(typeof view.excludeFromPresets).toBe('boolean')
  })

  it('returns null for an id that is not a tweak', () => {
    expect(toViewModel('installmas')).toBeNull()
    expect(toViewModel('nonsense')).toBeNull()
  })

  it('describes every action in the shipped catalogue without falling through', () => {
    for (const tweak of ALL_TWEAKS) {
      for (const action of tweak.actions) {
        const text = describeAction(action)
        expect(text, `${tweak.id}/${action.kind}`).toBeTruthy()
        expect(text, `${tweak.id}/${action.kind}`).not.toContain('undefined')
      }
    }
  })
})

describe('resolving ids from the renderer', () => {
  it('resolves known ids to catalogue entries', () => {
    const { tweaks, unknown } = resolveIds(['darkmode', 'hiddenfiles'])
    expect(tweaks).toHaveLength(2)
    expect(unknown).toEqual([])
  })

  /**
   * Three reasons an id can fail to resolve, and the user deserves to be told
   * them apart: the one tweak this app does not carry, a v1.0.1 id that is a
   * feature elsewhere in the app, and a genuinely unknown string. Dropping them
   * all silently would apply less than the user asked for without saying so.
   */
  it('reports the omitted tweak as omitted rather than unknown', () => {
    expect(resolveIds(['installmas']).unknown).toEqual([{ id: 'installmas', reason: 'omitted' }])
  })

  it('reports a mapped tool as a mapped tool', () => {
    const { tweaks, unknown } = resolveIds(['sfc', 'cleanmgr'])
    expect(tweaks).toHaveLength(0)
    expect(unknown.map((u) => u.reason)).toEqual(['mapped-tool', 'mapped-tool'])
  })

  it('reports anything else as unknown', () => {
    expect(resolveIds(['not-a-tweak']).unknown).toEqual([{ id: 'not-a-tweak', reason: 'unknown' }])
  })

  it('keeps the resolvable ids when some of the list does not resolve', () => {
    const { tweaks, unknown } = resolveIds(['darkmode', 'installmas', 'sfc', 'nope'])
    expect(tweaks).toHaveLength(1)
    expect(unknown).toHaveLength(3)
  })

  it('resolves every id the catalogue ships', () => {
    const { tweaks, unknown } = resolveIds(ALL_TWEAKS.map((t) => t.id))
    expect(tweaks).toHaveLength(TWEAKS_BY_ID.size)
    expect(unknown).toEqual([])
  })
})

describe('action descriptions', () => {
  it('names the service and its target start type', () => {
    expect(
      describeAction({ kind: 'service-start', name: 'WSearch', start: 4, running: false })
    ).toBe('Set the WSearch service to disabled')
  })

  it('says what a DNS change will do, including the reset case', () => {
    expect(describeAction({ kind: 'dns-servers', ipv4: ['1.1.1.1'], ipv6: [] })).toContain(
      'every connected adapter'
    )
    expect(describeAction({ kind: 'dns-servers', ipv4: [], ipv6: [] })).toContain('DHCP')
  })

  it('spells out that an Appx removal covers all users', () => {
    expect(describeAction({ kind: 'appx-remove', pattern: '*X*' })).toContain('all users')
  })

  it('counts the hosts entries rather than listing twenty-nine domains', () => {
    expect(describeAction({ kind: 'hosts-block', domains: ['a.com', 'b.com'] })).toBe(
      'Block 2 domain(s) in the hosts file'
    )
  })
})

describe('what an answer file request is allowed to contain', () => {
  it('accepts the switches and a tweak selection', () => {
    const { flags, tweakIds } = parseUnattendInput({
      bypassHardwareChecks: false,
      tweakIds: ['darkmode']
    })
    expect(flags).toEqual({ bypassHardwareChecks: false })
    expect(tweakIds).toEqual(['darkmode'])
  })

  /**
   * The script in an answer file runs elevated at first logon, before the user
   * has a desktop. Rejecting `script` outright — rather than ignoring it — is
   * what keeps that text sourced from the compiled-in catalogue alone.
   */
  it('refuses a script supplied by the caller', () => {
    expect(() => parseUnattendInput({ script: 'whoami' })).toThrow(/not accepted over IPC/)
  })

  it('refuses a product key supplied by the caller', () => {
    expect(() => parseUnattendInput({ productKey: 'AAAAA-BBBBB' })).toThrow(/not accepted over IPC/)
  })

  it('refuses an unknown option rather than dropping it', () => {
    expect(() => parseUnattendInput({ nonsense: true })).toThrow(/Unknown unattend option/)
  })

  it('refuses a switch that is not a boolean', () => {
    expect(() => parseUnattendInput({ hideOobeScreens: 'yes' })).toThrow(/Invalid unattend option/)
  })

  it('refuses a selection that is not a string array', () => {
    expect(() => parseUnattendInput({ tweakIds: [1, 2] })).toThrow(/Invalid tweak selection/)
  })

  it('treats no input as every switch at its default and nothing selected', () => {
    expect(parseUnattendInput(undefined)).toEqual({ flags: {}, tweakIds: [] })
  })
})
