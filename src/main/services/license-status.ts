/**
 * Reads Windows and Office activation status.
 *
 * Read-only by design. This is what stands in for the MAS toggle
 * redrum-optimizer-v1.0.1 shipped, and the whole point of the replacement is
 * that it reports the machine's state and points at Microsoft's own activation
 * settings instead of bypassing them.
 *
 * Nothing here needs elevation: `SoftwareLicensingProduct` is readable by any
 * user, so the panel works without the app being relaunched as administrator.
 */

import { execTracked, psUtf8 } from './exec-utf8'
import { buildLicenseReport, type LicenseReport, type RawLicenseRow } from '../../shared/license'

/**
 * `SoftwareLicensingProduct` lists every licence SKU Windows can validate —
 * typically 100–200 rows, almost all of them unlicensed placeholders — so the
 * filter is applied in the query rather than in JS. Fetching the lot and
 * filtering afterwards costs a second of serialisation for nothing.
 *
 * `ApplicationID` is the fixed GUID Microsoft uses for the Windows and Office
 * licensing application; filtering on `PartialProductKey` being present is what
 * actually narrows it to installed licences.
 */
const QUERY = [
  "$ErrorActionPreference = 'Stop';",
  'Get-CimInstance -ClassName SoftwareLicensingProduct',
  "-Filter 'PartialProductKey IS NOT NULL' |",
  'Select-Object Name, LicenseStatus, ProductKeyChannel, PartialProductKey,',
  'GracePeriodRemaining, LicenseStatusReason, Description |',
  'ConvertTo-Json -Compress -Depth 3'
].join(' ')

/** Parses the query output. Exported for tests; tolerant of a single-row result. */
export function parseLicenseRows(stdout: string): RawLicenseRow[] {
  const trimmed = stdout.trim()
  if (!trimmed) return []
  const parsed: unknown = JSON.parse(trimmed)
  // `ConvertTo-Json` unwraps a one-element array into a bare object, and a
  // machine with only a Windows licence and no Office hits that case every time.
  const rows = Array.isArray(parsed) ? parsed : [parsed]
  return rows.filter((row): row is RawLicenseRow => !!row && typeof row === 'object')
}

export async function readLicenseStatus(signal?: AbortSignal): Promise<LicenseReport> {
  const checkedAt = new Date().toISOString()
  if (process.platform !== 'win32') {
    return { windows: null, office: [], checkedAt, error: 'Activation status is Windows-only' }
  }
  try {
    const { stdout } = await execTracked(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', psUtf8(QUERY)],
      { timeout: 30_000, windowsHide: true, signal }
    )
    return buildLicenseReport(parseLicenseRows(stdout), checkedAt)
  } catch (cause) {
    /**
     * Reported rather than thrown. Activation status is informational, and the
     * Software Protection service (`sppsvc`) is exactly the kind of thing a user
     * of this app may have set to disabled — in which case the query fails and
     * the panel should say so, not take the page down with it.
     */
    return {
      windows: null,
      office: [],
      checkedAt,
      error: cause instanceof Error ? cause.message : String(cause)
    }
  }
}
