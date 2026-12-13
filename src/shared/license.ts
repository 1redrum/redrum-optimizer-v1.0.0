/**
 * Windows and Office activation status.
 *
 * This replaces the one entry from redrum-optimizer-v1.0.1 that is not ported:
 * its "Ejecutar MAS" toggle appended `irm "https://get.activated.win" | iex` to
 * the generated script — a remote script downloaded and executed with
 * administrator rights to bypass licence activation.
 *
 * What this offers instead is the thing a user actually needs when activation is
 * the problem: what state the machine is in, and where to fix it properly. It
 * reads and reports; it changes nothing.
 *
 * The numbers below come from the `SoftwareLicensingProduct` WMI class, whose
 * `LicenseStatus` is an integer with no friendly name — so the mapping is here,
 * with the consequence spelled out, rather than left as a bare digit in the UI.
 */

/** `SoftwareLicensingProduct.LicenseStatus`. */
export const LICENSE_STATUS = {
  unlicensed: 0,
  licensed: 1,
  /** Activation deadline not yet reached — the initial grace period. */
  oobGrace: 2,
  /** Out-of-tolerance grace: hardware changed enough to need reactivation. */
  ootGrace: 3,
  /** Non-genuine grace period. */
  nonGenuineGrace: 4,
  /** Notification state — what users see as "Activate Windows" watermarks. */
  notification: 5,
  /** Extended grace. */
  extendedGrace: 6
} as const

export type LicenseState = 'licensed' | 'grace' | 'notification' | 'unlicensed' | 'unknown'

/** Groups the seven raw values into the four states worth telling apart. */
export function toLicenseState(status: number): LicenseState {
  switch (status) {
    case LICENSE_STATUS.licensed:
      return 'licensed'
    case LICENSE_STATUS.oobGrace:
    case LICENSE_STATUS.ootGrace:
    case LICENSE_STATUS.nonGenuineGrace:
    case LICENSE_STATUS.extendedGrace:
      return 'grace'
    case LICENSE_STATUS.notification:
      return 'notification'
    case LICENSE_STATUS.unlicensed:
      return 'unlicensed'
    default:
      return 'unknown'
  }
}

/**
 * `SoftwareLicensingProduct.ProductKeyChannel`, normalised.
 *
 * Worth surfacing because it decides what the user can actually do: an OEM
 * licence is tied to the motherboard and cannot be moved to another machine, a
 * Retail one can, and a Volume or Subscription licence is managed by an
 * organisation rather than by the person looking at the screen.
 */
export type LicenseChannel = 'retail' | 'oem' | 'volume' | 'subscription' | 'unknown'

export function toLicenseChannel(channel: string | null | undefined): LicenseChannel {
  const value = (channel ?? '').toLowerCase()
  if (!value) return 'unknown'
  if (value.includes('oem')) return 'oem'
  if (value.includes('retail')) return 'retail'
  if (value.includes('volume') || value.includes('mak') || value.includes('kms')) return 'volume'
  if (value.includes('subscription')) return 'subscription'
  return 'unknown'
}

export interface LicensedProduct {
  /** As Windows reports it, e.g. "Windows(R), Professional edition". */
  name: string
  state: LicenseState
  /** The raw `LicenseStatus`, kept so an unexpected value is still reportable. */
  rawStatus: number
  channel: LicenseChannel
  /** Last five characters of the product key, which is all Windows exposes. */
  partialKey: string | null
  /** Days left before activation is required, when in a grace period. */
  graceDaysRemaining: number | null
  /** Windows' own reason string for a non-genuine or failed state. */
  statusReason: string | null
}

export interface LicenseReport {
  windows: LicensedProduct | null
  office: LicensedProduct[]
  /** Set when the status could not be read at all. */
  error?: string
  checkedAt: string
}

/**
 * One row as the WMI query returns it, before normalisation. Everything is
 * optional because WMI omits properties rather than nulling them, and a missing
 * property must not become `"undefined"` in the UI.
 */
export interface RawLicenseRow {
  Name?: string | null
  LicenseStatus?: number | null
  ProductKeyChannel?: string | null
  PartialProductKey?: string | null
  GracePeriodRemaining?: number | null
  LicenseStatusReason?: number | null
  Description?: string | null
}

/**
 * `GracePeriodRemaining` is in minutes, and is 0 for a fully licensed product.
 *
 * Rounding up matters: 1.2 days left reported as "1 day" is a day the user does
 * not have, and this number exists precisely so they do not get caught out.
 */
export function graceDays(minutes: number | null | undefined): number | null {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return null
  return Math.ceil(minutes / 60 / 24)
}

/** Products whose `Name` identifies them as a Windows operating system licence. */
export function isWindowsProduct(name: string): boolean {
  return /^Windows(\(R\))?[ ,]/i.test(name) || /^Windows\b/i.test(name)
}

export function isOfficeProduct(name: string): boolean {
  return /\bOffice\b|\bO365\b|\bMicrosoft 365\b/i.test(name)
}

/**
 * Turns the raw WMI rows into a report.
 *
 * Only rows with a `PartialProductKey` are considered: `SoftwareLicensingProduct`
 * lists every licence SKU Windows knows how to validate — well over a hundred on
 * a normal install — and all but the installed ones are unlicensed placeholders.
 * Without this filter the panel would report "unlicensed" for an activated
 * machine, which is the single most misleading thing it could say.
 */
export function buildLicenseReport(rows: RawLicenseRow[], checkedAt: string): LicenseReport {
  const installed = rows.filter((row) => {
    const key = (row.PartialProductKey ?? '').trim()
    return key.length > 0 && typeof row.Name === 'string' && row.Name.trim().length > 0
  })

  const products = installed.map((row): LicensedProduct => {
    const rawStatus = typeof row.LicenseStatus === 'number' ? row.LicenseStatus : -1
    return {
      name: (row.Name ?? '').trim(),
      state: toLicenseState(rawStatus),
      rawStatus,
      channel: toLicenseChannel(row.ProductKeyChannel),
      partialKey: (row.PartialProductKey ?? '').trim() || null,
      graceDaysRemaining: graceDays(row.GracePeriodRemaining),
      statusReason:
        typeof row.LicenseStatusReason === 'number' && row.LicenseStatusReason !== 0
          ? `0x${row.LicenseStatusReason.toString(16).toUpperCase()}`
          : null
    }
  })

  return {
    windows: products.find((p) => isWindowsProduct(p.name)) ?? null,
    office: products.filter((p) => isOfficeProduct(p.name)),
    checkedAt
  }
}

/** The official Windows settings page for activation. */
export const ACTIVATION_SETTINGS_URI = 'ms-settings:activation'
/** Microsoft's own activation troubleshooter, reachable from the same page. */
export const ACTIVATION_TROUBLESHOOT_URI = 'ms-settings:activation?troubleshoot'
