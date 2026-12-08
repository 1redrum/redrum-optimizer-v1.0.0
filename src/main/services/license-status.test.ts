import { describe, expect, it } from 'vitest'
import { parseLicenseRows } from './license-status'

describe('parsing the activation query output', () => {
  /**
   * `ConvertTo-Json` unwraps a one-element array into a bare object, and a
   * machine with a Windows licence and no Office hits that case every time —
   * which is most machines. Treating it as "no rows" would report an activated
   * Windows as not found.
   */
  it('handles the single-row case PowerShell unwraps', () => {
    const rows = parseLicenseRows('{"Name":"Windows 11 Pro","LicenseStatus":1}')
    expect(rows).toHaveLength(1)
    expect(rows[0].Name).toBe('Windows 11 Pro')
  })

  it('handles several rows', () => {
    expect(parseLicenseRows('[{"Name":"A"},{"Name":"B"}]')).toHaveLength(2)
  })

  it('returns nothing for empty output instead of throwing', () => {
    expect(parseLicenseRows('')).toEqual([])
    expect(parseLicenseRows('   \r\n ')).toEqual([])
  })

  it('drops anything that is not an object', () => {
    expect(parseLicenseRows('[null,{"Name":"A"},"x",3]')).toHaveLength(1)
  })
})
