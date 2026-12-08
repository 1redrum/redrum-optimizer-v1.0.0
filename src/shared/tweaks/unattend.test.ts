import { describe, expect, it } from 'vitest'
import { DOMParser } from '@xmldom/xmldom'
import { buildUnattendXml, DEFAULT_UNATTEND_OPTIONS, type UnattendOptions } from './unattend'

/**
 * A malformed answer file is not discovered until Setup is already running, with
 * no way to see why it was rejected, so these tests are about the file being
 * well-formed and internally consistent rather than about what it configures.
 */

const build = (overrides: Partial<UnattendOptions> = {}) =>
  buildUnattendXml({ ...DEFAULT_UNATTEND_OPTIONS, ...overrides })

/**
 * Parses strictly and surfaces anything the parser complains about.
 *
 * The tests run in the `node` environment, so there is no DOM — hence xmldom,
 * which is also what actually matters here: it reports malformedness through
 * its error handler rather than returning a `<parsererror>` document, so a
 * warning cannot slip past as a pass.
 */
function parse(xml: string) {
  const problems: string[] = []
  const doc = new DOMParser({
    onError: (level, message) => problems.push(`${level}: ${message}`)
  }).parseFromString(xml, 'text/xml')
  if (problems.length) throw new Error(`XML did not parse — ${problems.join('; ')}`)
  return doc
}

/**
 * xmldom's `getElementsByTagName` returns a live NodeList that is array-like but
 * carries no iterator, so spreading it throws rather than copying it.
 */
function els(
  scope: { getElementsByTagName(tag: string): { length: number; item(i: number): any } },
  tag: string
) {
  const list = scope.getElementsByTagName(tag)
  return Array.from({ length: list.length }, (_, i) => list.item(i))
}

/** The contents of one embedded `<File>`, by the tail of its path. */
function embeddedFile(xml: string, endsWith: string): string {
  const file = els(parse(xml), 'File').find((f) =>
    (f.getAttribute('path') as string | null)?.endsWith(endsWith)
  )
  if (!file) throw new Error(`no embedded file ending in ${endsWith}`)
  return file.textContent ?? ''
}

describe('autounattend.xml', () => {
  it('is well-formed with the defaults', () => {
    expect(() => parse(build())).not.toThrow()
  })

  it('is well-formed with every option off', () => {
    const off = build({
      bypassHardwareChecks: false,
      bypassOnlineAccount: false,
      hideOobeScreens: false,
      deferUpdatesDuringSetup: false,
      declineExpressSettings: false,
      disableCloudContent: false
    })
    expect(() => parse(off)).not.toThrow()
  })

  it('declares the passes Setup reads', () => {
    const doc = parse(build())
    const passes = els(doc, 'settings').map((s) => s.getAttribute('pass'))
    expect(passes).toContain('windowsPE')
    expect(passes).toContain('specialize')
    expect(passes).toContain('oobeSystem')
  })

  it('writes the five LabConfig bypasses only when asked', () => {
    expect(build()).toContain('BypassTPMCheck')
    expect(build()).toContain('BypassSecureBootCheck')
    expect(build({ bypassHardwareChecks: false })).not.toContain('LabConfig')
  })

  /**
   * The extraction step is what writes Specialize.ps1 and FirstLogon.ps1 to
   * disk. Running it second would reference scripts that do not exist yet, and
   * the install would continue with the customisation silently skipped.
   */
  it('extracts the embedded scripts before anything runs them', () => {
    const xml = build()
    const extractAt = xml.indexOf('ExtractScript )')
    const runAt = xml.indexOf('Scripts\\Specialize.ps1')
    expect(extractAt).toBeGreaterThan(-1)
    expect(extractAt).toBeLessThan(runAt)
  })

  it('numbers the specialize commands from one, without gaps', () => {
    const doc = parse(build())
    const specialize = els(doc, 'settings').find((s) => s.getAttribute('pass') === 'specialize')
    const orders = els(specialize!, 'Order').map((o) => Number(o.textContent))
    expect(orders).toEqual(orders.map((_, i) => i + 1))
  })

  /**
   * Disabling the network adapters is how OOBE is prevented from reaching
   * Microsoft's account service. If the re-enable at first logon were ever
   * dropped, Setup would finish and leave the machine with no network at all.
   */
  it('always re-enables the network adapters it disabled for OOBE', () => {
    const xml = build({ bypassOnlineAccount: true })
    expect(xml).toContain('Disable-NetAdapter')
    expect(xml).toContain('Enable-NetAdapter')
  })

  it('disables no adapter when the online-account bypass is off', () => {
    const xml = build({ bypassOnlineAccount: false })
    expect(xml).not.toContain('Disable-NetAdapter')
    expect(xml).not.toContain('BypassNRO')
  })

  it('re-enables Windows Update after deferring it for Setup', () => {
    const xml = build({ deferUpdatesDuringSetup: true })
    expect(xml).toContain('/v NoAutoUpdate /t REG_DWORD /d 1 /f')
    expect(xml).toContain('/v NoAutoUpdate /f')
  })

  /**
   * Order within the first-logon script, not within the document — the `<File>`
   * elements are declarations and their position says nothing about when they
   * run. Getting this wrong was the first version of this test.
   */
  it('undoes the setup-time workarounds before running the user script', () => {
    const firstLogon = embeddedFile(build({ script: 'Write-Host hello' }), 'FirstLogon.ps1')
    expect(firstLogon.indexOf('Enable-NetAdapter')).toBeLessThan(firstLogon.indexOf('redrum.ps1'))
    expect(firstLogon.indexOf('NoAutoUpdate')).toBeLessThan(firstLogon.indexOf('redrum.ps1'))
  })

  it('prompts for a product key when none is given, and supplies one when it is', () => {
    expect(build()).toContain('<WillShowUI>Always</WillShowUI>')
    const withKey = build({ productKey: 'ABCDE-FGHIJ-KLMNO-PQRST-UVWXY' })
    expect(withKey).toContain('ABCDE-FGHIJ-KLMNO-PQRST-UVWXY')
    expect(withKey).toContain('<WillShowUI>Never</WillShowUI>')
  })

  it('omits the script file entirely when there is no script', () => {
    expect(build({ script: '   ' })).not.toContain('redrum.ps1')
  })

  describe('escaping', () => {
    /**
     * The whole reason the script goes in CDATA. v1.0.1 ran a chain of
     * `replaceAll` over the script and interpolated it into a template that
     * already held its own entities, so a `<` or `&` in a tweak command could
     * produce an answer file Setup refuses to read.
     */
    it('survives a script full of XML metacharacters', () => {
      const nasty = `if ($a -lt 5 -and $b -gt 2) { Write-Host "a & b <tag> 'quoted'" }`
      const xml = build({ script: nasty })
      expect(() => parse(xml)).not.toThrow()
      // Round-trips byte for byte — no entity mangling in either direction.
      expect(embeddedFile(xml, 'redrum.ps1')).toBe(nasty)
    })

    it('survives a script containing a CDATA terminator', () => {
      const xml = build({ script: 'Write-Host "]]>"' })
      expect(() => parse(xml)).not.toThrow()
      expect(embeddedFile(xml, 'redrum.ps1')).toBe('Write-Host "]]>"')
    })

    it('escapes a product key rather than trusting it', () => {
      expect(() => parse(build({ productKey: 'A&B<C' }))).not.toThrow()
    })
  })
})
