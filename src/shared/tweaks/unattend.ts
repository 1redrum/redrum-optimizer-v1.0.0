/**
 * `autounattend.xml` generator, ported from redrum-optimizer-v1.0.1.
 *
 * Drops an answer file onto Windows installation media so Setup runs
 * unattended: it skips the OOBE screens, optionally bypasses the Windows 11
 * hardware requirements, creates a local account without an internet
 * connection, and runs the selected tweaks automatically at first logon.
 *
 * Two differences from v1.0.1, both about correctness:
 *
 *  1. It is a pure function. v1.0.1 read the script out of a `<div>` with
 *     `innerText`, which meant the answer file's contents depended on what the
 *     DOM happened to be showing — including the syntax-highlighting markup
 *     `highlight.js` had injected into it.
 *  2. Escaping is done once, in one place, and the script body goes in a CDATA
 *     section. v1.0.1 ran `replaceAll('&', '&amp;')` over the script and then
 *     interpolated it into a template that already contained its own `&amp;`
 *     and `&#xAB;` entities, so an `&` or a `<` in a tweak command could produce
 *     an answer file that Setup rejects as malformed — and a malformed answer
 *     file is discovered halfway through installing Windows.
 *
 * Everything the generated file does is a choice in `UnattendOptions`; nothing
 * is hardcoded on the user's behalf the way v1.0.1 hardcoded it.
 */

export interface UnattendOptions {
  /**
   * Bypass the Windows 11 TPM 2.0, Secure Boot, RAM, CPU and storage checks.
   * Written to HKLM\SYSTEM\Setup\LabConfig during windowsPE.
   */
  bypassHardwareChecks: boolean
  /**
   * Allow finishing Setup with a local account and no internet.
   *
   * Needs two halves to work, which is why v1.0.1 did both: `BypassNRO` tells
   * OOBE a network is not required, and every network adapter is disabled for the
   * specialize pass so OOBE cannot reach Microsoft's account service at all.
   * Both are undone at first logon — if the re-enable step is ever dropped, the
   * machine finishes Setup with no working network.
   */
  bypassOnlineAccount: boolean
  /** Skip the EULA, wireless setup and online account screens. */
  hideOobeScreens: boolean
  /**
   * Hold Windows Update off until the desktop is up.
   *
   * Setup pulling updates mid-install is the most common cause of an unattended
   * install hanging. Re-enabled by the first-logon script, so this is a delay,
   * not a permanent opt-out — unless `disableupdate` is among the tweaks.
   */
  deferUpdatesDuringSetup: boolean
  /** Opt out of the "express settings" telemetry defaults (`ProtectYourPC = 3`). */
  declineExpressSettings: boolean
  /** Turn off cloud-delivered Start menu and lock screen content on first boot. */
  disableCloudContent: boolean
  /**
   * The PowerShell to run at first logon — normally the exported tweak script.
   * Embedded verbatim in a CDATA section; may be empty.
   */
  script: string
  /**
   * Product key for Setup's UserData. v1.0.1 always wrote a placeholder of all
   * zeroes with `WillShowUI = Always`, which makes Setup prompt for a key rather
   * than supplying one. Left undefined that behaviour is preserved.
   */
  productKey?: string
}

export const DEFAULT_UNATTEND_OPTIONS: UnattendOptions = {
  bypassHardwareChecks: true,
  bypassOnlineAccount: true,
  hideOobeScreens: true,
  deferUpdatesDuringSetup: true,
  declineExpressSettings: true,
  disableCloudContent: true,
  script: ''
}

/** Setup rejects the whole answer file over one unescaped character. */
function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Wraps a script so XML never has to see its contents.
 *
 * A CDATA section cannot contain `]]>`, and there is no way to escape it inside
 * one — the only correct handling is to split the section around it. PowerShell
 * containing `]]>` is unlikely but entirely legal, and silently producing a
 * broken answer file is not an acceptable outcome for it.
 */
function cdata(value: string): string {
  return `<![CDATA[${value.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`
}

const ARCH = 'processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35"'
const SCOPE = 'language="neutral" versionScope="nonSxS"'

const LAB_CONFIG_BYPASSES = [
  'BypassTPMCheck',
  'BypassSecureBootCheck',
  'BypassRAMCheck',
  'BypassCPUCheck',
  'BypassStorageCheck'
]

/**
 * Numbers a list of commands and renders them.
 *
 * Setup runs `RunSynchronousCommand` elements in `Order` order, and a gap or a
 * repeat is a malformed answer file. Numbering the whole list in one place makes
 * that impossible to get wrong by construction, which hand-incrementing a
 * counter past a few conditional blocks does not.
 */
function runSynchronousCommands(paths: string[]): string {
  return paths
    .map(
      (path, i) => `        <RunSynchronousCommand wcm:action="add">
          <Order>${i + 1}</Order>
          <Path>${xmlEscape(path)}</Path>
        </RunSynchronousCommand>`
    )
    .join('\n')
}

/** Builds the `autounattend.xml` body for the given options. */
export function buildUnattendXml(options: UnattendOptions): string {
  const windowsPe: string[] = options.bypassHardwareChecks
    ? LAB_CONFIG_BYPASSES.map(
        (value) => `reg.exe add "HKLM\\SYSTEM\\Setup\\LabConfig" /v ${value} /t REG_DWORD /d 1 /f`
      )
    : []

  const specialize: string[] = [
    // Must come first: the `<File>` elements below only exist inside the answer
    // file until this runs and writes them to disk. Invoking Specialize.ps1
    // before it would reference a script that does not exist yet.
    `powershell.exe -NoProfile -Command "$xml = [xml]::new(); $xml.Load('C:\\Windows\\Panther\\unattend.xml'); $sb = [scriptblock]::Create( $xml.unattend.Extensions.ExtractScript ); Invoke-Command -ScriptBlock $sb -ArgumentList $xml;"`,
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\\Windows\\Setup\\Scripts\\Specialize.ps1"'
  ]
  if (options.bypassOnlineAccount) {
    specialize.push(
      'powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "Get-NetAdapter | Disable-NetAdapter -Confirm:$false"'
    )
  }

  // Specialize-pass registry work, as a list so the log names each step.
  const specializeSteps: string[] = []
  if (options.disableCloudContent) {
    specializeSteps.push(
      'reg.exe add "HKLM\\Software\\Policies\\Microsoft\\Windows\\CloudContent" /v "DisableCloudOptimizedContent" /t REG_DWORD /d 1 /f'
    )
  }
  if (options.bypassOnlineAccount) {
    specializeSteps.push(
      'reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\OOBE" /v BypassNRO /t REG_DWORD /d 1 /f'
    )
  }
  if (options.deferUpdatesDuringSetup) {
    specializeSteps.push(
      'reg.exe add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU" /v NoAutoUpdate /t REG_DWORD /d 1 /f',
      'reg.exe add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate" /v DisableWindowsUpdateAccess /t REG_DWORD /d 1 /f'
    )
  }

  // First-logon work, in order. Undoing the setup-time workarounds comes before
  // running the user's tweaks, so a failing tweak cannot leave the machine with
  // its network adapters down.
  const firstLogonSteps: string[] = []
  if (options.bypassOnlineAccount) {
    firstLogonSteps.push('Get-NetAdapter | Enable-NetAdapter -Confirm:$false')
  }
  if (options.deferUpdatesDuringSetup) {
    firstLogonSteps.push(
      'reg.exe delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU" /v NoAutoUpdate /f',
      'reg.exe delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate" /v DisableWindowsUpdateAccess /f'
    )
  }
  if (options.script.trim()) {
    firstLogonSteps.push("& 'C:\\Windows\\Setup\\Scripts\\redrum.ps1'")
  }

  const oobe = options.hideOobeScreens
    ? `        <HideEULAPage>true</HideEULAPage>
        <HideWirelessSetupInOOBE>true</HideWirelessSetupInOOBE>
        <HideOnlineAccountScreens>true</HideOnlineAccountScreens>
        <HideLocalAccountScreen>false</HideLocalAccountScreen>`
    : ''
  const protectYourPc = options.declineExpressSettings
    ? '        <ProtectYourPC>3</ProtectYourPC>'
    : ''

  const productKey = options.productKey
    ? `          <ProductKey>
            <Key>${xmlEscape(options.productKey)}</Key>
            <WillShowUI>Never</WillShowUI>
          </ProductKey>`
    : `          <ProductKey>
            <WillShowUI>Always</WillShowUI>
          </ProductKey>`

  const specializeScript = `$steps = @(
${specializeSteps.map((step) => `  { ${step}; };`).join('\n')}
);

& {
  foreach ($step in $steps) {
    '*** {0}' -f $step.ToString().Trim();
    & $step;
  }
} *>&1 | Out-String -Width 1KB -Stream >> "C:\\Windows\\Setup\\Scripts\\Specialize.log"`

  const firstLogonScript = `$steps = @(
${firstLogonSteps.map((step) => `  { ${step}; };`).join('\n')}
);

& {
  foreach ($step in $steps) {
    '*** {0}' -f $step.ToString().Trim();
    & $step;
  }
} *>&1 | Out-String -Width 1KB -Stream >> "C:\\Windows\\Setup\\Scripts\\FirstLogon.log"`

  const files: string[] = [
    `    <File path="C:\\Windows\\Setup\\Scripts\\Specialize.ps1">${cdata(specializeScript)}</File>`,
    `    <File path="C:\\Windows\\Setup\\Scripts\\FirstLogon.ps1">${cdata(firstLogonScript)}</File>`
  ]
  if (options.script.trim()) {
    files.unshift(
      `    <File path="C:\\Windows\\Setup\\Scripts\\redrum.ps1">${cdata(options.script)}</File>`
    )
  }

  return `<?xml version="1.0" encoding="utf-8"?>
<unattend xmlns="urn:schemas-microsoft-com:unattend" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
  <!-- Generated by REDRUM Optimizer -->
  <settings pass="windowsPE">
    <component name="Microsoft-Windows-Setup" ${ARCH} ${SCOPE}>
      <UserData>
${productKey}
        <AcceptEula>true</AcceptEula>
      </UserData>
      <UseConfigurationSet>false</UseConfigurationSet>${
        windowsPe.length
          ? `\n      <RunSynchronous>\n${runSynchronousCommands(windowsPe)}\n      </RunSynchronous>`
          : ''
      }
    </component>
  </settings>
  <settings pass="specialize">
    <component name="Microsoft-Windows-Deployment" ${ARCH} ${SCOPE}>
      <RunSynchronous>
${runSynchronousCommands(specialize)}
      </RunSynchronous>
    </component>
  </settings>
  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-Shell-Setup" ${ARCH} ${SCOPE}>
      <OOBE>
${[oobe, protectYourPc].filter(Boolean).join('\n')}
      </OOBE>
      <FirstLogonCommands>
        <SynchronousCommand wcm:action="add">
          <Order>1</Order>
          <CommandLine>powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\\Windows\\Setup\\Scripts\\FirstLogon.ps1"</CommandLine>
        </SynchronousCommand>
      </FirstLogonCommands>
    </component>
  </settings>
  <Extensions xmlns="urn:redrum:unattend">
    <ExtractScript>${cdata(EXTRACT_SCRIPT)}</ExtractScript>
${files.join('\n')}
  </Extensions>
</unattend>
`
}

/**
 * Written into the answer file and run during specialize: it walks the
 * `<File>` elements above and writes each one to disk before anything tries to
 * execute them. Taken from v1.0.1, which took it from the well-known
 * `unattend.xml` extension pattern.
 *
 * The encoding switch matters: `.ps1` must be UTF-8 with a BOM or PowerShell
 * misreads non-ASCII, and `.reg` must be UTF-16LE or reg.exe refuses the file.
 */
const EXTRACT_SCRIPT = `param(
    [xml] $Document
);

foreach( $file in $Document.unattend.Extensions.File ) {
    $path = [System.Environment]::ExpandEnvironmentVariables( $file.GetAttribute( 'path' ) );
    mkdir -Path ( $path | Split-Path -Parent ) -ErrorAction 'SilentlyContinue';
    $encoding = switch( [System.IO.Path]::GetExtension( $path ) ) {
        { $_ -in '.ps1', '.xml' } { [System.Text.UTF8Encoding]::new( $true ); }
        { $_ -in '.reg', '.vbs', '.js' } { [System.Text.UnicodeEncoding]::new( $false, $true ); }
        default { [System.Text.Encoding]::Default; }
    };
    $bytes = $encoding.GetPreamble() + $encoding.GetBytes( $file.InnerText.Trim() );
    [System.IO.File]::WriteAllBytes( $path, $bytes );
}`
