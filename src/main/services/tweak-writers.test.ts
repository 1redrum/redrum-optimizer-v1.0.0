import { describe, expect, it } from 'vitest'
import {
  HOSTS_BLOCK_END,
  HOSTS_BLOCK_START,
  isCloudOnly,
  isDeletablePath,
  isSafeAppxPattern,
  isSafeDnsServer,
  isSafeHostname,
  OFFLINE,
  parseJsonStringArray,
  RECALL_ON_DATA_ACCESS,
  rewriteHostsBlock
} from './tweak-writers'
import { ALL_TWEAKS } from '../../shared/tweaks/catalog'

describe('Appx pattern validation', () => {
  it('accepts the wildcard forms the catalogue uses', () => {
    for (const pattern of [
      '*Microsoft.WindowsStore*',
      '*WebExperience*',
      'Microsoft.CoPilot',
      'Microsoft.Windows.Ai.Copilot.Provider'
    ]) {
      expect(isSafeAppxPattern(pattern), pattern).toBe(true)
    }
  })

  /**
   * The pattern is interpolated into a PowerShell string, so anything that could
   * close the quote and start a statement has to be refused. The catalogue is
   * compiled in, but a future edit must not be able to turn a package name into
   * code.
   */
  it('refuses anything that could escape the PowerShell string', () => {
    for (const pattern of [
      "X'; Remove-Item C:\\ -Recurse; '",
      'X$(whoami)',
      'X`nY',
      'X;Y',
      'X | Out-File',
      'X"Y'
    ]) {
      expect(isSafeAppxPattern(pattern), pattern).toBe(false)
    }
  })

  it('covers every Appx pattern and package in the shipped catalogue', () => {
    for (const tweak of ALL_TWEAKS) {
      for (const action of tweak.actions) {
        if (action.kind === 'appx-remove') {
          expect(isSafeAppxPattern(action.pattern), `${tweak.id}: ${action.pattern}`).toBe(true)
        }
        if (action.kind === 'appx-deprovision') {
          expect(isSafeAppxPattern(action.package), `${tweak.id}: ${action.package}`).toBe(true)
        }
      }
    }
  })
})

describe('DNS resolver validation', () => {
  it('accepts the addresses the catalogue ships', () => {
    for (const address of ['8.8.8.8', '1.1.1.1', '149.112.112.112', '94.140.15.15']) {
      expect(isSafeDnsServer(address, 'ipv4'), address).toBe(true)
    }
    for (const address of ['2001:4860:4860::8888', '2620:fe::fe', '2a10:50c0::ad1:ff']) {
      expect(isSafeDnsServer(address, 'ipv6'), address).toBe(true)
    }
  })

  it('refuses an out-of-range octet and anything that is not an address', () => {
    for (const address of ['256.1.1.1', '8.8.8', '8.8.8.8.8', "1.1.1.1'; calc; '", '']) {
      expect(isSafeDnsServer(address, 'ipv4'), address).toBe(false)
    }
  })

  it('covers every resolver in the shipped catalogue', () => {
    for (const tweak of ALL_TWEAKS) {
      for (const action of tweak.actions) {
        if (action.kind !== 'dns-servers') continue
        for (const a of action.ipv4)
          expect(isSafeDnsServer(a, 'ipv4'), `${tweak.id}: ${a}`).toBe(true)
        for (const a of action.ipv6)
          expect(isSafeDnsServer(a, 'ipv6'), `${tweak.id}: ${a}`).toBe(true)
      }
    }
  })
})

describe('hostname validation', () => {
  it('accepts the Adobe endpoints the catalogue blocks', () => {
    for (const host of ['activate.adobe.com', 'adobe-dns-1.adobe.io', 'cc-api-data.adobe.io']) {
      expect(isSafeHostname(host), host).toBe(true)
    }
  })

  it('refuses a bare label, an address and anything with whitespace or a path', () => {
    for (const host of ['localhost', '0.0.0.0 evil.com', 'a b.com', 'x.com/y', '-x.com', '']) {
      expect(isSafeHostname(host), host).toBe(false)
    }
  })

  it('covers every domain in the shipped catalogue', () => {
    for (const tweak of ALL_TWEAKS) {
      for (const action of tweak.actions) {
        if (action.kind !== 'hosts-block') continue
        for (const d of action.domains) expect(isSafeHostname(d), `${tweak.id}: ${d}`).toBe(true)
      }
    }
  })
})

describe('rewriting the hosts block', () => {
  const existing = ['# Copyright (c) 1993-2009 Microsoft Corp.', '127.0.0.1 localhost', ''].join(
    '\r\n'
  )

  it('appends a delimited block and leaves the rest of the file alone', () => {
    const result = rewriteHostsBlock(existing, ['a.com', 'b.com'])
    expect(result).toContain('127.0.0.1 localhost')
    expect(result).toContain(HOSTS_BLOCK_START)
    expect(result).toContain('0.0.0.0 a.com')
    expect(result).toContain(HOSTS_BLOCK_END)
  })

  /**
   * v1.0.1 appended with `Add-Content`, so applying its Adobe tweak twice wrote
   * every entry twice and there was no way to remove them again.
   */
  it('is idempotent — applying twice gives the same file', () => {
    const once = rewriteHostsBlock(existing, ['a.com'])
    expect(rewriteHostsBlock(once, ['a.com'])).toBe(once)
  })

  it('replaces the previous block rather than stacking a second one', () => {
    const once = rewriteHostsBlock(existing, ['a.com'])
    const twice = rewriteHostsBlock(once, ['b.com'])
    expect(twice).toContain('0.0.0.0 b.com')
    expect(twice).not.toContain('0.0.0.0 a.com')
    expect(twice.match(new RegExp(HOSTS_BLOCK_START, 'g')) ?? []).toHaveLength(1)
  })

  it('removes the block entirely when given no domains, which is the revert', () => {
    const once = rewriteHostsBlock(existing, ['a.com'])
    const reverted = rewriteHostsBlock(once, [])
    expect(reverted).not.toContain(HOSTS_BLOCK_START)
    expect(reverted).toContain('127.0.0.1 localhost')
  })

  it('never touches an entry the user added by hand', () => {
    const handEdited = [existing, '10.0.0.5 my-nas', ''].join('\r\n')
    const result = rewriteHostsBlock(rewriteHostsBlock(handEdited, ['a.com']), [])
    expect(result).toContain('10.0.0.5 my-nas')
  })

  /**
   * A start marker with no end — a hand edit, or a write interrupted partway —
   * would make a naive splice swallow everything after it, including the user's
   * own entries.
   */
  it('survives a start marker with no matching end without eating the file', () => {
    const broken = ['127.0.0.1 localhost', HOSTS_BLOCK_START, '0.0.0.0 half.com'].join('\r\n')
    const result = rewriteHostsBlock(broken, ['a.com'])
    expect(result).toContain('127.0.0.1 localhost')
    expect(result).toContain('0.0.0.0 a.com')
    expect(result.match(new RegExp(HOSTS_BLOCK_START, 'g')) ?? []).toHaveLength(1)
  })

  it('writes CRLF, like every other tool that edits this file', () => {
    const result = rewriteHostsBlock(existing, ['a.com'])
    expect(result).toContain('\r\n')
    expect(result.split('\r\n').some((l) => l.includes('\n'))).toBe(false)
  })

  it('handles an empty file', () => {
    expect(rewriteHostsBlock('', ['a.com'])).toContain('0.0.0.0 a.com')
  })
})

describe('deletable paths', () => {
  it('accepts the AI payload paths the catalogue targets', () => {
    for (const path of [
      'C:\\Program Files\\WindowsApps\\Microsoft.Copilot_1.0_x64__8wekyb3d8bbwe',
      'C:\\Users\\x\\AppData\\Local\\Packages\\Microsoft.Windows.Ai.Something',
      'C:\\Windows\\SystemApps\\Microsoft.Windows.Copilot_cw5n1h2txyewy'
    ]) {
      expect(isDeletablePath(path), path).toBe(true)
    }
  })

  /**
   * This action exists for exactly one tweak. An allowlist is what stops a
   * catalogue edit turning it into a recursive delete of anywhere else — and
   * these are TrustedInstaller-owned folders, so a mistake is not recoverable.
   */
  it('refuses anywhere else, including the obvious disasters', () => {
    for (const path of [
      'C:\\',
      'C:\\Windows',
      'C:\\Windows\\System32',
      'C:\\Users\\x\\Documents',
      'C:\\Program Files\\WindowsApps'
    ]) {
      expect(isDeletablePath(path), path).toBe(false)
    }
  })

  it('refuses a path containing a traversal rather than normalising it', () => {
    expect(
      isDeletablePath('C:\\Program Files\\WindowsApps\\Microsoft.Copilot\\..\\..\\..\\Windows')
    ).toBe(false)
  })

  it('is case-insensitive, like the filesystem', () => {
    expect(isDeletablePath('c:\\program files\\windowsapps\\microsoft.copilot_x')).toBe(true)
  })
})

describe('cloud-only file detection', () => {
  /**
   * The guard that makes the OneDrive migration safe. v1.0.1 moved the folder
   * with `robocopy /mov` and then force-deleted it, with no check — so on an
   * account using Files On-Demand it destroyed the only copy of every
   * online-only file, unattended, from a checkbox.
   */
  it('recognises both placeholder attributes', () => {
    expect(isCloudOnly(RECALL_ON_DATA_ACCESS)).toBe(true)
    expect(isCloudOnly(OFFLINE)).toBe(true)
    // Combined with ordinary attributes, which is how they actually appear.
    expect(isCloudOnly(RECALL_ON_DATA_ACCESS | 0x20)).toBe(true)
  })

  it('treats an ordinary local file as safe to move', () => {
    // FILE_ATTRIBUTE_ARCHIVE | FILE_ATTRIBUTE_NORMAL
    expect(isCloudOnly(0x20)).toBe(false)
    expect(isCloudOnly(0x80)).toBe(false)
    expect(isCloudOnly(0)).toBe(false)
  })

  /**
   * A synced-and-available OneDrive file carries REPARSE_POINT (0x400) and
   * PINNED (0x80000) without either recall attribute. Treating those as
   * cloud-only would refuse every migration on a normal OneDrive account.
   */
  it('does not mistake a downloaded OneDrive file for a placeholder', () => {
    expect(isCloudOnly(0x400 | 0x80000 | 0x20)).toBe(false)
  })
})

describe('PowerShell JSON array output', () => {
  /**
   * `ConvertTo-Json` unwraps a one-element array into a bare value, so a single
   * removed package arrives as a string rather than a list. Not handling that is
   * how a count of one becomes a count of zero.
   */
  it('handles the single-element case PowerShell unwraps', () => {
    expect(parseJsonStringArray('"Microsoft.BingNews"')).toEqual(['Microsoft.BingNews'])
  })

  it('handles a list, an empty list and empty output', () => {
    expect(parseJsonStringArray('["a","b"]')).toEqual(['a', 'b'])
    expect(parseJsonStringArray('[]')).toEqual([])
    expect(parseJsonStringArray('   ')).toEqual([])
  })

  it('drops anything that is not a string instead of throwing', () => {
    expect(parseJsonStringArray('[1,"a",null]')).toEqual(['a'])
    expect(parseJsonStringArray('{"a":1}')).toEqual([])
  })
})
