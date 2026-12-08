import { describe, expect, it } from 'vitest'
import {
  buildLicenseReport,
  graceDays,
  isOfficeProduct,
  isWindowsProduct,
  LICENSE_STATUS,
  toLicenseChannel,
  toLicenseState,
  type RawLicenseRow
} from './license'

const AT = '2026-12-08T12:00:00.000Z'

describe('license state', () => {
  it('reports an activated machine as licensed', () => {
    expect(toLicenseState(LICENSE_STATUS.licensed)).toBe('licensed')
  })

  it('groups all four grace variants together', () => {
    for (const status of [
      LICENSE_STATUS.oobGrace,
      LICENSE_STATUS.ootGrace,
      LICENSE_STATUS.nonGenuineGrace,
      LICENSE_STATUS.extendedGrace
    ]) {
      expect(toLicenseState(status)).toBe('grace')
    }
  })

  it('keeps the notification state apart from unlicensed', () => {
    // Notification is the "Activate Windows" watermark state — the licence
    // exists and has lapsed, which is a different conversation from never
    // having had one.
    expect(toLicenseState(LICENSE_STATUS.notification)).toBe('notification')
    expect(toLicenseState(LICENSE_STATUS.unlicensed)).toBe('unlicensed')
  })

  /** A status Windows adds in future must not be reported as unlicensed. */
  it('reports an unrecognised status as unknown, not as a problem', () => {
    expect(toLicenseState(99)).toBe('unknown')
    expect(toLicenseState(-1)).toBe('unknown')
  })
})

describe('license channel', () => {
  it('recognises the channels Windows reports', () => {
    expect(toLicenseChannel('Retail')).toBe('retail')
    expect(toLicenseChannel('OEM:DM')).toBe('oem')
    expect(toLicenseChannel('OEM:NONSLP')).toBe('oem')
    expect(toLicenseChannel('Volume:MAK')).toBe('volume')
    expect(toLicenseChannel('Volume:GVLK')).toBe('volume')
    expect(toLicenseChannel('Subscription')).toBe('subscription')
  })

  it('treats a missing or unfamiliar channel as unknown', () => {
    expect(toLicenseChannel(null)).toBe('unknown')
    expect(toLicenseChannel('')).toBe('unknown')
    expect(toLicenseChannel('SomethingNew')).toBe('unknown')
  })
})

describe('grace period', () => {
  /**
   * Rounding up, not down: 1.2 days reported as "1 day" is a day the user does
   * not have, and this number exists so they are not caught out by it.
   */
  it('rounds part days up', () => {
    expect(graceDays(60 * 24)).toBe(1)
    expect(graceDays(60 * 24 + 1)).toBe(2)
    expect(graceDays(60 * 24 * 29.5)).toBe(30)
  })

  it('reports nothing for an activated product', () => {
    // Windows sets this to 0 once activated, not to null.
    expect(graceDays(0)).toBeNull()
    expect(graceDays(null)).toBeNull()
    expect(graceDays(undefined)).toBeNull()
  })
})

describe('product identification', () => {
  it('recognises the Windows SKU names Windows actually reports', () => {
    for (const name of [
      'Windows(R), Professional edition',
      'Windows(R) Operating System, VOLUME_KMSCLIENT channel',
      'Windows 11 Home'
    ]) {
      expect(isWindowsProduct(name), name).toBe(true)
    }
  })

  it('does not mistake an Office SKU for Windows', () => {
    expect(isWindowsProduct('Office 16, Office16ProPlusVL_KMS_Client edition')).toBe(false)
  })

  it('recognises the Office and Microsoft 365 names', () => {
    for (const name of [
      'Office 16, Office16ProPlusVL_KMS_Client edition',
      'Microsoft 365 Apps for enterprise',
      'Office 19, O365ProPlusRetail edition'
    ]) {
      expect(isOfficeProduct(name), name).toBe(true)
    }
  })
})

describe('building the report', () => {
  const windowsRow: RawLicenseRow = {
    Name: 'Windows(R), Professional edition',
    LicenseStatus: 1,
    ProductKeyChannel: 'Retail',
    PartialProductKey: 'ABCDE',
    GracePeriodRemaining: 0,
    LicenseStatusReason: 0
  }

  it('reports the installed Windows licence', () => {
    const report = buildLicenseReport([windowsRow], AT)
    expect(report.windows?.state).toBe('licensed')
    expect(report.windows?.channel).toBe('retail')
    expect(report.windows?.partialKey).toBe('ABCDE')
    expect(report.checkedAt).toBe(AT)
  })

  /**
   * The single most important behaviour here. `SoftwareLicensingProduct` lists
   * every SKU Windows can validate — well over a hundred on a normal install,
   * all of them status 0 with no product key. Without the PartialProductKey
   * filter the panel would tell an activated user their Windows is unlicensed.
   */
  it('ignores the hundred unlicensed SKU placeholders Windows also lists', () => {
    const placeholders: RawLicenseRow[] = Array.from({ length: 120 }, (_, i) => ({
      Name: `Windows(R), Placeholder ${i} edition`,
      LicenseStatus: 0,
      PartialProductKey: null
    }))
    const report = buildLicenseReport([...placeholders, windowsRow], AT)
    expect(report.windows?.state).toBe('licensed')
    expect(report.windows?.partialKey).toBe('ABCDE')
  })

  it('lists Office separately and can report several Office products', () => {
    const report = buildLicenseReport(
      [
        windowsRow,
        { ...windowsRow, Name: 'Office 16, ProPlus edition', PartialProductKey: 'FGHIJ' },
        { ...windowsRow, Name: 'Microsoft 365 Apps for enterprise', PartialProductKey: 'KLMNO' }
      ],
      AT
    )
    expect(report.office).toHaveLength(2)
    expect(report.windows?.name).toContain('Windows')
  })

  it('surfaces the grace countdown and the reason code when there is one', () => {
    const report = buildLicenseReport(
      [
        {
          ...windowsRow,
          LicenseStatus: LICENSE_STATUS.oobGrace,
          GracePeriodRemaining: 60 * 24 * 7,
          LicenseStatusReason: 0xc004f009
        }
      ],
      AT
    )
    expect(report.windows?.state).toBe('grace')
    expect(report.windows?.graceDaysRemaining).toBe(7)
    expect(report.windows?.statusReason).toBe('0xC004F009')
  })

  it('reports no reason code for a healthy licence', () => {
    expect(buildLicenseReport([windowsRow], AT).windows?.statusReason).toBeNull()
  })

  it('survives rows with properties WMI omitted entirely', () => {
    const report = buildLicenseReport([{ Name: 'Windows 11 Pro', PartialProductKey: 'XXXXX' }], AT)
    expect(report.windows?.state).toBe('unknown')
    expect(report.windows?.rawStatus).toBe(-1)
    expect(report.windows?.channel).toBe('unknown')
    expect(report.windows?.graceDaysRemaining).toBeNull()
  })

  it('returns a report with nothing found rather than throwing on no rows', () => {
    const report = buildLicenseReport([], AT)
    expect(report.windows).toBeNull()
    expect(report.office).toEqual([])
  })

  it('drops a row with a key but no usable name', () => {
    expect(buildLicenseReport([{ Name: '   ', PartialProductKey: 'ABCDE' }], AT).windows).toBeNull()
  })
})
