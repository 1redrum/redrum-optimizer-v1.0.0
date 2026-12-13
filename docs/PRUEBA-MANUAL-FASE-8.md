# Prueba manual — fase 8

> **Generado.** No editar a mano: sale de `scripts/phase8-checklist.ts` a partir
> de `src/shared/tweaks/catalog`. Para regenerarlo:
>
> ```
> npx tsx scripts/phase8-checklist.ts
> ```

120 tweaks en el catálogo del Optimizer (35 low · 67 medium · 12 high · 6 irreversible), más los 8 que
`tools-mapping.ts` deriva a páginas que ya existían. 96
necesitan elevación y 18 sólo surten efecto tras reiniciar.

Ninguno se ha aplicado nunca a una máquina real: hasta ahora todo está verificado
por pruebas unitarias y por la vista previa de producto, que no toca el sistema.
Esta lista existe para que eso deje de ser cierto de forma ordenada.

## La máquina

- Windows 11, a ser posible la misma build que el equipo de destino
  (`winver`). Varios tweaks declaran `minWindowsBuild` y no se ofrecen por
  debajo de esa build, así que en una máquina vieja no los verás.
- **Máquina virtual con instantáneas**, o un equipo que puedas reinstalar. La
  pasada 4 no tiene vuelta atrás y la 3 toca seguridad.
- Cuenta de administrador. Sin ella el Optimizer se muestra en modo lectura
  (`optimizer.notElevated`) y 96 de los 120 tweaks no se pueden aplicar.
- **Protección del sistema activada** en C:. `restore-point.ts` detecta que está
  desactivada de forma independiente del idioma y, si lo está, el motor aborta
  cualquier lote de riesgo medio o superior en vez de seguir sin red.
- Instantánea limpia *antes* de empezar, y otra entre pasadas.

## Llevarlo a la máquina

Desde este repositorio, en Windows:

```
npm ci
npm run package:win
```

Deja en `dist/` un `REDRUM-Setup-1.0.0.exe` y un `REDRUM-Portable-1.0.0.exe`.
Para la prueba conviene el portable: no escribe en Archivos de programa ni deja
desinstalador, así que la instantánea vuelve a un estado más limpio.

Si prefieres ejecutarlo desde el código, `npm run dev` en la propia máquina de
pruebas. Lo que **no** sirve para esta fase es `npm run dev:ui`: es la vista
previa con datos de muestra y no toca el sistema.

## Cómo anotar

Cada tweak lleva, además de su casilla, el comando que confirma el cambio y el
valor que se espera ver. El orden de cada pasada es: **leer → aplicar → confirmar
→ deshacer → confirmar que volvió**. Lo que importa anotar es dónde se rompe esa
cadena, no que el interruptor se ponga en verde:

1. **Leer.** Abre `/optimizer` y pulsa *Rescan*. El estado que muestra cada fila
   (`applied` / `not-applied` / `partial` / `unknown` / `unreadable`) tiene que
   coincidir con lo que diga el comando *antes* de tocar nada. Aquí es donde
   aparecen los `read()` mal escritos, y es la parte que ninguna prueba unitaria
   puede cubrir.
2. **Aplicar.** El cajón de aplicación debe decir qué va a hacer, pedir UAC una
   sola vez para todo el lote y crear el punto de restauración cuando toca.
3. **Confirmar** con el comando de la lista.
4. **Deshacer** desde la página de Recuperación.
5. **Confirmar que volvió** con el mismo comando. Un `revert` que deja el valor
   a 0 donde antes no existía ninguno *no* es volver atrás: es otro cambio.

Un tweak que falle anótalo con su id, lo que mostraba la app y lo que mostraba el
comando. Un fallo del motor no debería detener el resto del lote — eso también se
está probando.


## Pasada 1 — riesgo bajo

Cosméticos o triviales de revertir. Son los únicos que **no** obligan a punto de restauración, así que sirven para estrenar la máquina y comprobar que leer, aplicar y deshacer funcionan.

35 tweaks.

- [ ] **`faxscan`** — Desactivar Fax y Escáner
  <br>`debloat` · admin · **reinicio**
  - `windows-feature` → `powershell -NoProfile -Command "(Get-WindowsOptionalFeature -Online -FeatureName FaxServicesClientPackage).State"`
    <br>esperado: Disabled

- [ ] **`fullscreenoptimizations`** — Desactivar optimizaciones de pantalla completa
  <br>`gaming` · sin admin
  - `registry-dword` → `reg query "HKCU\System\GameConfigStore" /v GameDVR_DXGIHonorFSEWindowsCompatible`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`gamebar`** — Desactivar Barra de juegos
  <br>`gaming` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\GameDVR" /v AllowGameDVR`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\GameDVR" /v AppCaptureEnabled`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\GameBar" /v UseNexusForGameBarEnabled`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\GameBar" /v ShowStartupPanel`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`gamemode`** — Desactivar modo de juego
  <br>`gaming` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\GameDVR" /v AutoGameModeEnabled`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\GameBar" /v AutoGameModeEnabled`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`mouseacc`** — Desactivar aceleración del ratón
  <br>`gaming` · sin admin
  - `registry-string` → `reg query "HKCU\Control Panel\Mouse" /v MouseSpeed`
    <br>esperado: REG_SZ 0
  - `registry-string` → `reg query "HKCU\Control Panel\Mouse" /v MouseThreshold1`
    <br>esperado: REG_SZ 0
  - `registry-string` → `reg query "HKCU\Control Panel\Mouse" /v MouseThreshold2`
    <br>esperado: REG_SZ 0

- [ ] **`screenrecording`** — Desactivar capturas
  <br>`gaming` · admin
  - `registry-dword` → `reg query "HKCU\System\GameConfigStore" /v GameDVR_Enabled`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\GameDVR" /v AllowGameDVR`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`windowedoptimizations`** — Desactivar optimizaciones para juegos en ventana
  <br>`gaming` · sin admin
  - `registry-string` → `reg query "HKCU\Software\Microsoft\DirectX\UserGpuPreferences" /v DirectXUserGlobalSettings`
    <br>esperado: REG_SZ SwapEffectUpgradeEnable=0;

- [ ] **`classicmenu`** — Restaurar menú contextual clásico
  <br>`misc` · sin admin · **reinicio**
  - `registry-default` → `reg query "HKCU\Software\Classes\CLSID\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\InprocServer32" /ve`
    <br>esperado: (Predeterminado) = (vacío)

- [ ] **`darkmode`** — Activar modo oscuro
  <br>`misc` · sin admin
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Themes\Personalize" /v AppsUseLightTheme`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Themes\Personalize" /v SystemUsesLightTheme`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`detailedbsod`** — Activar pantalla azul de la muerte (BSOD) detallada
  <br>`misc` · admin
  - `registry-dword` → `reg query "HKLM\System\CurrentControlSet\Control\CrashControl" /v DisplayParameters`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`endtask`** — Agregar 'Finalizar tarea' al menú contextual
  <br>`misc` · sin admin
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced\TaskbarDeveloperSettings" /v TaskbarEndTask`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`filextensions`** — Mostrar extensiones de archivo
  <br>`misc` · sin admin
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\Advanced" /v HideFileExt`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`hiddenfiles`** — Mostrar archivos ocultos
  <br>`misc` · sin admin
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\Advanced" /v Hidden`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`homegallery`** — Eliminar Inicio y Galería en el Explorador de archivos
  <br>`misc` · sin admin
  - `registry-dword` → `reg query "HKCU\Software\Classes\CLSID\{f874310e-b6b7-47dc-bc84-b9e6b38f5903}" /v System.IsPinnedToNameSpaceTree`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Classes\CLSID\{e88865ea-0e1c-4e20-9aa6-edcd0212c87c}" /v System.IsPinnedToNameSpaceTree`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced" /v LaunchTo`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`numlockstartup`** — Desactivar Bloq Num al iniciar
  <br>`misc` · sin admin · **reinicio**
  - `registry-string` → `reg query "HKCU\Control Panel\Keyboard" /v InitialKeyboardIndicators`
    <br>esperado: REG_SZ 0

- [ ] **`recentapps`** — Ocultar aplicaciones agregadas recientemente
  <br>`misc` · sin admin
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Start" /v ShowRecentList`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`snapflyout`** — Desactivar diseños de acoplamiento
  <br>`misc` · sin admin
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\Advanced" /v EnableSnapAssistFlyout`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`stickykeys`** — Desactivar teclas especiales
  <br>`misc` · sin admin
  - `registry-string` → `reg query "HKCU\Control Panel\Accessibility\StickyKeys" /v Flags`
    <br>esperado: REG_SZ 58

- [ ] **`taskbarleft`** — Mover los iconos de la barra de tareas a la izquierda
  <br>`misc` · sin admin · **reinicio**
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced" /v TaskbarAl`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`verboselogon`** — Activar inicio de sesión detallado
  <br>`misc` · admin · **reinicio**
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System" /v VerboseStatus`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`adguardns`** — DNS de AdGuard
  <br>`performance` · admin · excluyente: `dns`
  - `dns-servers` → `powershell -NoProfile -Command "Get-DnsClientServerAddress -AddressFamily IPv4 | Format-Table -AutoSize"`
    <br>esperado: 94.140.14.14, 94.140.15.15

- [ ] **`balanced`** — Equilibrado
  <br>`performance` · admin · excluyente: `power-plan`
  - `power-scheme` → `powercfg /getactivescheme`
    <br>esperado: GUID 381b4222-f694-41f0-9685-ff5bb260df2e

- [ ] **`cloudflaredns`** — DNS de Cloudflare
  <br>`performance` · admin · excluyente: `dns`
  - `dns-servers` → `powershell -NoProfile -Command "Get-DnsClientServerAddress -AddressFamily IPv4 | Format-Table -AutoSize"`
    <br>esperado: 1.1.1.1, 1.0.0.1

- [ ] **`dnsautomatic`** — Automático (DHCP)
  <br>`performance` · admin · excluyente: `dns`
  - `dns-servers` → `powershell -NoProfile -Command "Get-DnsClientServerAddress -AddressFamily IPv4 | Format-Table -AutoSize"`
    <br>esperado: vuelve a DHCP (lista vacía)

- [ ] **`googledns`** — DNS de Google
  <br>`performance` · admin · excluyente: `dns`
  - `dns-servers` → `powershell -NoProfile -Command "Get-DnsClientServerAddress -AddressFamily IPv4 | Format-Table -AutoSize"`
    <br>esperado: 8.8.8.8, 8.8.4.4

- [ ] **`mousedelay`** — Desactivar retraso del ratón
  <br>`performance` · sin admin
  - `registry-string` → `reg query "HKCU\Control Panel\Desktop" /v MenuShowDelay`
    <br>esperado: REG_SZ 0
  - `registry-string` → `reg query "HKCU\Control Panel\Mouse" /v MouseHoverTime`
    <br>esperado: REG_SZ 0

- [ ] **`opendns`** — OpenDNS
  <br>`performance` · admin · excluyente: `dns`
  - `dns-servers` → `powershell -NoProfile -Command "Get-DnsClientServerAddress -AddressFamily IPv4 | Format-Table -AutoSize"`
    <br>esperado: 208.67.222.222, 208.67.220.220

- [ ] **`quad9dns`** — DNS de Quad9
  <br>`performance` · admin · excluyente: `dns`
  - `dns-servers` → `powershell -NoProfile -Command "Get-DnsClientServerAddress -AddressFamily IPv4 | Format-Table -AutoSize"`
    <br>esperado: 9.9.9.9, 149.112.112.112

- [ ] **`transparency`** — Desactivar transparencia de Windows
  <br>`performance` · sin admin
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize" /v EnableTransparency`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`default0user`** — Eliminar usuario 'default0'
  <br>`privacy` · admin
  - `run` → `(operación de un solo paso)`
    <br>esperado: termina con código 0; nada que leer después

- [ ] **`appexperience`** — Desactivar recopilación de datos de experiencia de la aplicación
  <br>`telemetry` · admin
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\Application Experience\Microsoft Compatibility Appraiser" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\Application Experience\Microsoft Compatibility Appraiser Exp" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\Application Experience\StartupAppTask" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\Application Experience\PcaPatchDbTask" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\Application Experience\MareBackup" /fo list`
    <br>esperado: Estado: Deshabilitado

- [ ] **`nvidiatelemetry`** — Desactivar telemetría de Nvidia
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\NVIDIA Corporation\NvControlPanel2\Client" /v OptInOrOutPreference`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\NVIDIA Corporation\Global\FTS" /v EnableRID44231`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\NVIDIA Corporation\Global\FTS" /v EnableRID64640`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\NVIDIA Corporation\Global\FTS" /v EnableRID66610`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SYSTEM\CurrentControlSet\Services\nvlddmkm\Global\Startup" /v SendTelemetryData`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-default` → `reg query "HKLM\SYSTEM\CurrentControlSet\Services\nvlddmkm\Parameters\Global\Startup\SendTelemetryData" /ve`
    <br>esperado: (Predeterminado) = 0
  - `task-enabled` → `schtasks /query /tn "\NvTmMon_{B2FE1952-0186-46C3-BAEC-A80AA35AC5B8}" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\NvTmRep_{B2FE1952-0186-46C3-BAEC-A80AA35AC5B8}" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\NvTmRepOnLogon_{B2FE1952-0186-46C3-BAEC-A80AA35AC5B8}" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `service-start` → `sc qc NvTelemetryContainer`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido

- [ ] **`officetelemetry`** — Desactivar telemetría de Office
  <br>`telemetry` · sin admin
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Office\15.0\Outlook\Options\Mail" /v EnableLogging`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Office\16.0\Outlook\Options\Mail" /v EnableLogging`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Office\15.0\Outlook\Options\Calendar" /v EnableCalendarLogging`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Office\16.0\Outlook\Options\Calendar" /v EnableCalendarLogging`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Office\15.0\Word\Options" /v EnableLogging`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Office\16.0\Word\Options" /v EnableLogging`
    <br>esperado: REG_DWORD 0x0 (0)
    <br>y 12 más del mismo tipo — la lista entera está en el catálogo
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Office\OfficeTelemetryAgentFallBack" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Office\OfficeTelemetryAgentLogOn" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Office\OfficeTelemetryAgentFallBack2016" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Office\OfficeTelemetryAgentLogOn2016" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Office\Office 15 Subscription Heartbeat" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Office\Office 16 Subscription Heartbeat" /fo list`
    <br>esperado: Estado: Deshabilitado

- [ ] **`powershelltelemetry`** — Desactivar telemetría de PowerShell
  <br>`telemetry` · admin
  - `env-var` → `reg query "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v POWERSHELL_TELEMETRY_OPTOUT`
    <br>esperado: POWERSHELL_TELEMETRY_OPTOUT = 1

- [ ] **`vscodetelemetry`** — Desactivar telemetría de VS Code
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Wow6432Node\Microsoft\VSCommon\14.0\SQM" /v OptIn`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Wow6432Node\Microsoft\VSCommon\15.0\SQM" /v OptIn`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Wow6432Node\Microsoft\VSCommon\16.0\SQM" /v OptIn`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Wow6432Node\Microsoft\VSCommon\17.0\SQM" /v OptIn`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\Software\Policies\Microsoft\VisualStudio\SQM" /v OptIn`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\VisualStudio\Telemetry" /v TurnOffSwitch`
    <br>esperado: REG_DWORD 0x1 (1)
    <br>y 6 más del mismo tipo — la lista entera está en el catálogo
  - `registry-delete` → `reg query "HKLM\Software\Microsoft\VisualStudio\DiagnosticsHub" /v LogLevel`
    <br>esperado: el valor no existe (ERROR)


## Pasada 2 — riesgo medio

Cambian comportamiento pero revierten limpio. A partir de aquí el motor exige punto de restauración (`restorePointIsMandatory`), y si no lo consigue crear, aborta el lote entero.

67 tweaks.

- [ ] **`consumerfeatures`** — Desactivar características para consumidores
  <br>`debloat` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\CloudContent" /v DisableWindowsConsumerFeatures`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`copilot`** — Desactivar Copilot
  <br>`debloat` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsCopilot" /v TurnOffWindowsCopilot`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKCU\Software\Policies\Microsoft\Windows\WindowsCopilot" /v TurnOffWindowsCopilot`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Notifications\Settings" /v AutoOpenCopilotLargeScreens`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced" /v ShowCopilotButton`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\Shell\Copilot" /v CopilotDisabledReason`
    <br>esperado: REG_SZ IsEnabledForGeographicRegionFailed
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsCopilot" /v AllowCopilotRuntime`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Shell Extensions\Blocked" /v {CB3B0003-8088-4EDE-8769-8B354AB2FF8C}`
    <br>esperado: REG_SZ  
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\Shell\Copilot" /v IsCopilotAvailable`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\Shell\Copilot\BingChat" /v IsUserEligible`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`debloatbrave`** — Reducir el bloat de Brave
  <br>`debloat` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\BraveSoftware\Brave" /v BraveRewardsDisabled`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\BraveSoftware\Brave" /v BraveWalletDisabled`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\BraveSoftware\Brave" /v BraveAIChatEnabled`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\BraveSoftware\Brave" /v BraveStatsPingEnabled`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\BraveSoftware\Brave" /v BraveNewsDisabled`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\BraveSoftware\Brave" /v BraveTalkDisabled`
    <br>esperado: REG_DWORD 0x1 (1)
    <br>y 9 más del mismo tipo — la lista entera está en el catálogo

- [ ] **`debloatedge`** — Reducir el bloat de Edge
  <br>`debloat` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Edge" /v EdgeEnhanceImagesEnabled`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Edge" /v PersonalizationReportingEnabled`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Edge" /v ShowRecommendationsEnabled`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Edge" /v HideFirstRunExperience`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Edge" /v UserFeedbackAllowed`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Edge" /v ConfigureDoNotTrack`
    <br>esperado: REG_DWORD 0x1 (1)
    <br>y 21 más del mismo tipo — la lista entera está en el catálogo

- [ ] **`hideai`** — Ocultar botón Copilot en el Explorador
  <br>`debloat` · sin admin
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced" /v ShowCopilotButton`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`iexplorer`** — Desactivar Internet Explorer
  <br>`debloat` · admin · **reinicio**
  - `windows-feature` → `powershell -NoProfile -Command "(Get-WindowsOptionalFeature -Online -FeatureName Internet-Explorer-Optional-amd64).State"`
    <br>esperado: Disabled

- [ ] **`mediaplayer`** — Desactivar Media Player
  <br>`debloat` · admin · **reinicio**
  - `windows-feature` → `powershell -NoProfile -Command "(Get-WindowsOptionalFeature -Online -FeatureName WindowsMediaPlayer).State"`
    <br>esperado: Disabled

- [ ] **`msstoreupdates`** — Desactivar actualizaciones automáticas de aplicaciones
  <br>`debloat` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\WindowsStore" /v AutoDownload`
    <br>esperado: REG_DWORD 0x2 (2)

- [ ] **`notepadrewrite`** — Desactivar IA del Bloc de notas
  <br>`debloat` · admin
  - `registry-dword` → `reg query "HKLM\Software\Policies\WindowsNotepad" /v DisableAIFeatures`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Notepad" /v ShowRewriteButton`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`paintai`** — Desactivar la IA de Paint
  <br>`debloat` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Paint" /v DisableCocreator`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Paint" /v DisableGenerativeFill`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Paint" /v DisableImageCreator`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Paint" /v DisableGenerativeErase`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Paint" /v DisableRemoveBackground`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`recall`** — Eliminar Recall
  <br>`debloat` · admin · **reinicio**
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsAI" /v DisableAIDataAnalysis`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsAI" /v AllowRecallEnablement`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsAI" /v TurnOffSavingSnapshots`
    <br>esperado: REG_DWORD 0x1 (1)
  - `windows-feature` → `powershell -NoProfile -Command "(Get-WindowsOptionalFeature -Online -FeatureName Recall).State"`
    <br>esperado: Disabled
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\WindowsAI\"`
    <br>esperado: todas las tareas bajo la carpeta, deshabilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\Recall\"`
    <br>esperado: todas las tareas bajo la carpeta, deshabilitadas

- [ ] **`taskbarwidgets`** — Eliminar widgets de la barra de tareas
  <br>`debloat` · admin
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced" /v ShowTaskViewButton`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\PolicyManager\default\NewsAndInterests\AllowNewsAndInterests" /v value`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Feeds" /v EnableFeeds`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\CloudContent" /v DisableCloudOptimizedContent`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`xbox`** — Eliminar Xbox
  <br>`debloat` · admin
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\Microsoft.XboxSpeechToTextOverlay_8wekyb3d8bbwe"`
    <br>esperado: la clave existe
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\Microsoft.Xbox.TCUI_8wekyb3d8bbwe"`
    <br>esperado: la clave existe
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\Microsoft.XboxApp_8wekyb3d8bbwe"`
    <br>esperado: la clave existe
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\Microsoft.XboxGamingOverlay_8wekyb3d8bbwe"`
    <br>esperado: la clave existe
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\Microsoft.XboxGameOverlay_8wekyb3d8bbwe"`
    <br>esperado: la clave existe
  - `service-start` → `sc qc XblAuthManager`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc XblGameSave`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc XboxGipSvc`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc XboxNetApiSvc`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido

- [ ] **`mpo`** — Desactivar superposición multiplano (MPO)
  <br>`misc` · admin · **reinicio**
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\Dwm" /v OverlayTestMode`
    <br>esperado: REG_DWORD 0x5 (5)

- [ ] **`utctime`** — Establecer el reloj del sistema en UTC
  <br>`misc` · admin · **reinicio**
  - `registry-dword` → `reg query "HKLM\SYSTEM\CurrentControlSet\Control\TimeZoneInformation" /v RealTimeIsUniversal`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`disablehibernation`** — Desactivar hibernación
  <br>`performance` · admin
  - `hibernate` → `powercfg /a`
    <br>esperado: Hibernar no aparece disponible

- [ ] **`disableprefetch`** — Desactivar SysMain
  <br>`performance` · admin
  - `service-start` → `sc qc SysMain`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido

- [ ] **`faststartup`** — Desactivar Inicio rápido
  <br>`performance` · admin · **reinicio**
  - `registry-dword` → `reg query "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Power" /v HiberbootEnabled`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`hags`** — Desactivar HAGS
  <br>`performance` · admin · **reinicio**
  - `registry-dword` → `reg query "HKLM\SYSTEM\CurrentControlSet\Control\GraphicsDrivers" /v HwSchMode`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`highperformance`** — Alto rendimiento
  <br>`performance` · admin · excluyente: `power-plan`
  - `power-scheme` → `powercfg /getactivescheme`
    <br>esperado: GUID 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c

- [ ] **`ipv6`** — Establecer IPv4 como preferido
  <br>`performance` · admin · **reinicio**
  - `registry-dword` → `reg query "HKLM\SYSTEM\CurrentControlSet\Services\Tcpip6\Parameters" /v DisabledComponents`
    <br>esperado: REG_DWORD 0x20 (32)

- [ ] **`storagesense`** — Desactivar sensor de almacenamiento
  <br>`performance` · sin admin
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\StorageSense\Parameters\StoragePolicy" /v 01`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`ultimateperformance`** — Máximo rendimiento
  <br>`performance` · admin · excluyente: `power-plan`
  - `power-scheme` → `powercfg /getactivescheme`
    <br>esperado: GUID e9a42b02-d5df-448d-aa00-03f14749eb61

- [ ] **`wsearch`** — Desactivar búsqueda
  <br>`performance` · admin
  - `service-start` → `sc qc WSearch`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido

- [ ] **`accinfoaccess`** — Desactivar el acceso de las aplicaciones a la información de la cuenta
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\userAccountInformation" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`activityfeed`** — Desactivar historial de actividades
  <br>`privacy` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\System" /v EnableActivityFeed`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`aigenerationaccess`** — Desactivar el acceso de las aplicaciones a la generación de IA
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\systemAIModels" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`automap`** — Desactivar descarga automática de mapas
  <br>`privacy` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Maps" /v AllowUntriggeredNetworkTrafficOnSettingsPage`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Maps" /v AutoDownloadAndUpdateMapData`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`backgroundapps`** — Desactivar las aplicaciones en segundo plano de Microsoft Store
  <br>`privacy` · sin admin
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\BackgroundAccessApplications" /v GlobalUserDisabled`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`calendaraccess`** — Desactivar el acceso de las aplicaciones al calendario
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\appointments" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`callhistoryaccess`** — Desactivar el acceso de las aplicaciones al historial de llamadas
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\phoneCallHistory" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`cameraccess`** — Desactivar el acceso de las aplicaciones a la cámara
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\webcam" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`cloudsync`** — Desactivar sincronización en la nube
  <br>`privacy` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\SettingSync" /v DisableSettingSync`
    <br>esperado: REG_DWORD 0x2 (2)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\SettingSync" /v DisableSettingSyncUserOverride`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\SettingSync" /v DisableSyncOnPaidNetwork`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\SettingSync" /v SyncPolicy`
    <br>esperado: REG_DWORD 0x5 (5)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\SettingSync" /v DisableApplicationSettingSync`
    <br>esperado: REG_DWORD 0x2 (2)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\SettingSync" /v DisableApplicationSettingSyncUserOverride`
    <br>esperado: REG_DWORD 0x1 (1)
    <br>y 18 más del mismo tipo — la lista entera está en el catálogo

- [ ] **`contactsaccess`** — Desactivar el acceso de las aplicaciones a los contactos
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\contacts" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`diagaccess`** — Desactivar el acceso de las aplicaciones a los datos de diagnóstico
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\appDiagnostics" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`emailaccess`** — Desactivar el acceso de las aplicaciones al correo electrónico
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\email" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`locationaccess`** — Desactivar el acceso de las aplicaciones a la ubicación
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\location" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`lockscreencamera`** — Desactivar cámara desde pantalla de bloqueo
  <br>`privacy` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Personalization" /v NoLockScreenCamera`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`messagingaccess`** — Desactivar el acceso de las aplicaciones a los mensajes
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\chat" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`microphoneaccess`** — Desactivar el acceso de las aplicaciones al micrófono
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`motionaccess`** — Desactivar el acceso de las aplicaciones a los datos de movimiento
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\activity" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`notificationaccess`** — Desactivar el acceso de las aplicaciones a las notificaciones
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\userNotificationListener" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`notificationtray`** — Desactivar bandeja de notificaciones
  <br>`privacy` · sin admin
  - `registry-dword` → `reg query "HKCU\Software\Policies\Microsoft\Windows\Explorer" /v DisableNotificationCenter`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`phoneaccess`** — Desactivar el acceso de las aplicaciones al teléfono
  <br>`privacy` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\AppPrivacy" /v LetAppsAccessPhone`
    <br>esperado: REG_DWORD 0x2 (2)
  - `registry-multi-sz` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\AppPrivacy" /v LetAppsAccessPhone_UserInControlOfTheseApps`
    <br>esperado: REG_MULTI_SZ vacío
  - `registry-multi-sz` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\AppPrivacy" /v LetAppsAccessPhone_ForceAllowTheseApps`
    <br>esperado: REG_MULTI_SZ vacío
  - `registry-multi-sz` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\AppPrivacy" /v LetAppsAccessPhone_ForceDenyTheseApps`
    <br>esperado: REG_MULTI_SZ vacío

- [ ] **`radioaccess`** — Desactivar el acceso de las aplicaciones a las señales de radio
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\radios" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`recordingsaccess`** — Desactivar el acceso de las aplicaciones a las grabaciones
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\graphicsCaptureProgrammatic" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`screenshotborderaccess`** — Desactivar el acceso de las aplicaciones a bordes de captura de pantalla
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\graphicsCaptureWithoutBorder" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`systemaccess`** — Desactivar el acceso de las aplicaciones a los archivos del sistema
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\documentsLibrary" /v Value`
    <br>esperado: REG_SZ Deny
  - `registry-string` → `reg query "HKLM\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\picturesLibrary" /v Value`
    <br>esperado: REG_SZ Deny
  - `registry-string` → `reg query "HKLM\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\videosLibrary" /v Value`
    <br>esperado: REG_SZ Deny
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\broadFileSystemAccess" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`tasksaccess`** — Desactivar el acceso de las aplicaciones a las tareas
  <br>`privacy` · admin
  - `registry-string` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\userDataTasks" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`trustedaccess`** — Desactivar el acceso de las aplicaciones a dispositivos de confianza
  <br>`privacy` · sin admin
  - `registry-string` → `reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\DeviceAccess\Global\{C1D23ACC-752B-43E5-8448-8D0E519CD6D6}" /v Value`
    <br>esperado: REG_SZ Deny

- [ ] **`voiceactivationaccess`** — Desactivar el acceso de las aplicaciones a la activación por voz
  <br>`privacy` · sin admin
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Speech_OneCore\Settings\VoiceActivation\UserPreferenceForAllApps" /v AgentActivationEnabled`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`adobetelemetry`** — Bloquear red de Adobe
  <br>`telemetry` · admin
  - `hosts-block` → `findstr /c:"REDRUM" %SystemRoot%\System32\drivers\etc\hosts`
    <br>esperado: bloque delimitado con 29 dominio(s)

- [ ] **`adobeupdates`** — Desactivar actualizaciones en segundo plano de Adobe
  <br>`telemetry` · admin · fuera de presets
  - `task-enabled` → `schtasks /query /tn "\Adobe Acrobat Update Task" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `service-start` → `sc qc AdobeARMservice`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido
  - `service-start` → `sc qc adobeupdateservice`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido

- [ ] **`ccleanertelemetry`** — Desactivar telemetría de CCleaner
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKCU\Software\Piriform\CCleaner" /v Monitoring`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Piriform\CCleaner" /v HelpImproveCCleaner`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Piriform\CCleaner" /v SystemMonitoring`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Piriform\CCleaner" /v UpdateAuto`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Piriform\CCleaner" /v UpdateCheck`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Piriform\CCleaner" /v CheckTrialOffer`
    <br>esperado: REG_DWORD 0x0 (0)
    <br>y 6 más del mismo tipo — la lista entera está en el catálogo

- [ ] **`cloudbasedspeech`** — Desactivar reconocimiento de voz basado en la nube
  <br>`telemetry` · sin admin
  - `registry-dword` → `reg query "HKCU\Software\Microsoft\Speech_OneCore\Settings\OnlineSpeechPrivacy" /v HasAccepted`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`defaultupdate`** — Windows Update: configuración por defecto
  <br>`telemetry` · admin · excluyente: `update-policy`
  - `registry-delete` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU" /v NoAutoUpdate`
    <br>esperado: el valor no existe (ERROR)
  - `registry-delete` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU" /v AUOptions`
    <br>esperado: el valor no existe (ERROR)
  - `registry-delete` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\DeliveryOptimization" /v DODownloadMode`
    <br>esperado: el valor no existe (ERROR)
  - `registry-delete` → `reg query "HKLM\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings" /v BranchReadinessLevel`
    <br>esperado: el valor no existe (ERROR)
  - `registry-delete` → `reg query "HKLM\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings" /v DeferFeatureUpdatesPeriodInDays`
    <br>esperado: el valor no existe (ERROR)
  - `registry-delete` → `reg query "HKLM\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings" /v FlightSettingsMaxPauseDays`
    <br>esperado: el valor no existe (ERROR)
  - `service-start` → `sc qc BITS`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc wuauserv`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc UsoSvc`
    <br>esperado: START_TYPE = 2 AUTO_START; servicio en ejecución
  - `service-start` → `sc qc WaaSMedicSvc`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\InstallService\"`
    <br>esperado: todas las tareas bajo la carpeta, habilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\UpdateOrchestrator\"`
    <br>esperado: todas las tareas bajo la carpeta, habilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\UpdateAssistant\"`
    <br>esperado: todas las tareas bajo la carpeta, habilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\WaaSMedic\"`
    <br>esperado: todas las tareas bajo la carpeta, habilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\WindowsUpdate\"`
    <br>esperado: todas las tareas bajo la carpeta, habilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\WindowsUpdate\"`
    <br>esperado: todas las tareas bajo la carpeta, habilitadas

- [ ] **`deliveryoptimization`** — Desactivar optimización de la entrega
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\DeliveryOptimization" /v DODownloadMode`
    <br>esperado: REG_DWORD 0x63 (99)

- [ ] **`driverupdates`** — Desactivar actualizaciones de controladores de hardware
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate" /v ExcludeWUDriversInQualityUpdate`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\WindowsUpdate\UpdatePolicy\PolicyState" /v ExcludeWUDrivers`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\DriverSearching" /v SearchOrderConfig`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`googleupdates`** — Desactivar actualizaciones en segundo plano de Google
  <br>`telemetry` · admin · fuera de presets
  - `service-start` → `sc qc gupdate`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido
  - `service-start` → `sc qc gupdatem`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido

- [ ] **`handwriting`** — Desactivar recopilación de datos de escritura a mano
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\InputPersonalization" /v RestrictImplicitInkCollection`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\InputPersonalization" /v RestrictImplicitTextCollection`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\Software\Policies\Microsoft\Windows\HandwritingErrorReports" /v PreventHandwritingErrorReports`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\TabletPC" /v PreventHandwritingDataSharing`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\InputPersonalization" /v AllowInputPersonalization`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\InputPersonalization\TrainedDataStore" /v HarvestContacts`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`mediatelemetry`** — Desactivar telemetría de Media Player
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\MediaPlayer\Preferences" /v UsageTracking`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKCU\Software\Policies\Microsoft\WindowsMediaPlayer" /v PreventCDDVDMetadataRetrieval`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKCU\Software\Policies\Microsoft\WindowsMediaPlayer" /v PreventMusicFileMetadataRetrieval`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKCU\Software\Policies\Microsoft\WindowsMediaPlayer" /v PreventRadioPresetsRetrieval`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\WMDRM" /v DisableOnline`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`meteredconnection`** — Desactivar actualizaciones en conexiones con límite de datos
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings" /v AllowAutoWindowsUpdateDownloadOverMeteredNetwork`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`targetads`** — Desactivar anuncios personalizados
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\CloudContent" /v DisableSoftLanding`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\Software\Policies\Microsoft\Windows\CloudContent" /v DisableWindowsSpotlightFeatures`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\Software\Policies\Microsoft\Windows\CloudContent" /v DisableWindowsConsumerFeatures`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\Software\Policies\Microsoft\Windows\CloudContent" /v DisableTailoredExperiencesWithDiagnosticData`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKCU\Software\Policies\Microsoft\Windows\CloudContent" /v DisableTailoredExperiencesWithDiagnosticData`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKCU\Software\Policies\Microsoft\Windows\CloudContent" /v TailoredExperiencesWithDiagnosticDataEnabled`
    <br>esperado: REG_DWORD 0x0 (0)
    <br>y 13 más del mismo tipo — la lista entera está en el catálogo

- [ ] **`wfeedback`** — Desactivar recopilación de datos de comentarios
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKCU\SOFTWARE\Microsoft\Siuf\Rules" /v NumberOfSIUFInPeriod`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\DataCollection" /v DoNotShowFeedbackNotifications`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\DataCollection" /v DoNotShowFeedbackNotifications`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`windowsdrm`** — Desactivar acceso a Internet para Windows DRM
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\WMDRM" /v DisableOnline`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`wsearchtelemetry`** — Desactivar telemetría de búsqueda de Windows
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v ConnectedSearchPrivacy`
    <br>esperado: REG_DWORD 0x3 (3)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v AllowSearchToUseLocation`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v EnableDynamicContentInWSB`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v ConnectedSearchUseWeb`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v DisableWebSearch`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-string` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v PreventUnwantedAddIns`
    <br>esperado: REG_SZ  
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v PreventRemoteQueries`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v AlwaysUseAutoLangDetection`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v AllowIndexingEncryptedStoresOrItems`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v ConnectedSearchUseWebOverMeteredConnections`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v AllowCloudSearch`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\Windows Search" /v AllowCortana`
    <br>esperado: REG_DWORD 0x0 (0)
    <br>y 13 más del mismo tipo — la lista entera está en el catálogo

- [ ] **`wtelemetry`** — Desactivar telemetría de Windows
  <br>`telemetry` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\DataCollection" /v AllowDesktopAnalyticsProcessing`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\DataCollection" /v AllowDeviceNameInTelemetry`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\DataCollection" /v MicrosoftEdgeDataOptIn`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\DataCollection" /v AllowWUfBCloudProcessing`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\DataCollection" /v AllowUpdateComplianceProcessing`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\DataCollection" /v AllowCommercialDataPipeline`
    <br>esperado: REG_DWORD 0x0 (0)
    <br>y 27 más del mismo tipo — la lista entera está en el catálogo
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\Customer Experience Improvement Program\Consolidator" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\Customer Experience Improvement Program\KernelCeipTask" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\Customer Experience Improvement Program\UsbCeip" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\Autochk\Proxy" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\DiskDiagnostic\Microsoft-Windows-DiskDiagnosticDataCollector" /fo list`
    <br>esperado: Estado: Deshabilitado
  - `task-enabled` → `schtasks /query /tn "\Microsoft\Windows\Feedback\Siuf\DmClient" /fo list`
    <br>esperado: Estado: Deshabilitado
    <br>y 3 más del mismo tipo — la lista entera está en el catálogo
  - `service-start` → `sc qc DiagTrack`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc diagsvc`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc WerSvc`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc wercplsupport`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido


## Pasada 3 — riesgo alto

Debilitan una protección real o quitan un componente de Windows. **Uno por uno**, con comprobación y reversión entre cada uno. Ninguno entra en los presets.

12 tweaks.

- [ ] **`hyperv`** — Desactivar Hyper-V
  <br>`debloat` · admin · **reinicio** · fuera de presets
  - `windows-feature` → `powershell -NoProfile -Command "(Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All).State"`
    <br>esperado: Disabled

- [ ] **`coreisolation`** — Desactivar aislamiento del núcleo
  <br>`performance` · admin · **reinicio** · fuera de presets
  - `registry-dword` → `reg query "HKLM\System\CurrentControlSet\Control\DeviceGuard\Scenarios\HypervisorEnforcedCodeIntegrity" /v Enabled`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`limitdefender`** — Limitar uso de la CPU para Defender
  <br>`performance` · admin · fuera de presets
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows Defender\Scan" /v AvgCPULoadFactor`
    <br>esperado: REG_DWORD 0x19 (25)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows Defender\Scan" /v ScanAvgCPULoadFactor`
    <br>esperado: REG_DWORD 0x19 (25)

- [ ] **`manualservices`** — Servicios a manual — filtrado
  <br>`performance` · admin · fuera de presets
  - `service-start` → `sc qc ALG`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc AppMgmt`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc AppReadiness`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc AxInstSV`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc BTAGService`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc BcastDVRUserService`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
    <br>y 149 más del mismo tipo — la lista entera está en el catálogo

- [ ] **`manualservicesfull`** — Servicios a manual — lista completa sin filtrar
  <br>`performance` · admin · **reinicio** · fuera de presets
  - `service-start` → `sc qc ALG`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc AppMgmt`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc AppReadiness`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc Appinfo`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc AxInstSV`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
  - `service-start` → `sc qc BDESVC`
    <br>esperado: START_TYPE = 3 DEMAND_START (manual); servicio detenido
    <br>y 176 más del mismo tipo — la lista entera está en el catálogo

- [ ] **`biometrics`** — Desactivar biometría
  <br>`privacy` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Biometrics" /v Enabled`
    <br>esperado: REG_DWORD 0x0 (0)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Biometrics\Credential Provider" /v Enabled`
    <br>esperado: REG_DWORD 0x0 (0)

- [ ] **`bitlocker`** — Desactivar el cifrado de unidad de BitLocker
  <br>`privacy` · admin · fuera de presets
  - `registry-dword` → `reg query "HKLM\SYSTEM\CurrentControlSet\Control\BitLocker" /v PreventDeviceEncryption`
    <br>esperado: REG_DWORD 0x1 (1)
  - `run` → `(operación de un solo paso)`
    <br>esperado: termina con código 0; nada que leer después

- [ ] **`updatepause`** — Extender el límite de pausa para Windows Update
  <br>`privacy` · admin
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings" /v FlightSettingsMaxPauseDays`
    <br>esperado: REG_DWORD 0x1c84 (7300)

- [ ] **`wpbt`** — Desactivar tabla binaria de la plataforma Windows (WPBT)
  <br>`privacy` · admin · **reinicio**
  - `registry-dword` → `reg query "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager" /v DisableWpbtExecution`
    <br>esperado: REG_DWORD 0x1 (1)

- [ ] **`disableupdate`** — Desactivar actualizaciones
  <br>`telemetry` · admin · excluyente: `update-policy` · fuera de presets
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU" /v NoAutoUpdate`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU" /v AUOptions`
    <br>esperado: REG_DWORD 0x1 (1)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Policies\Microsoft\Windows\DeliveryOptimization" /v DODownloadMode`
    <br>esperado: REG_DWORD 0x63 (99)
  - `service-start` → `sc qc BITS`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido
  - `service-start` → `sc qc wuauserv`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido
  - `service-start` → `sc qc UsoSvc`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido
  - `service-start` → `sc qc WaaSMedicSvc`
    <br>esperado: START_TYPE = 4 DISABLED; servicio detenido
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\InstallService\"`
    <br>esperado: todas las tareas bajo la carpeta, deshabilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\UpdateOrchestrator\"`
    <br>esperado: todas las tareas bajo la carpeta, deshabilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\UpdateAssistant\"`
    <br>esperado: todas las tareas bajo la carpeta, deshabilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\WaaSMedic\"`
    <br>esperado: todas las tareas bajo la carpeta, deshabilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\Windows\WindowsUpdate\"`
    <br>esperado: todas las tareas bajo la carpeta, deshabilitadas
  - `tasks-under` → `schtasks /query /fo list | findstr /i "\Microsoft\WindowsUpdate\"`
    <br>esperado: todas las tareas bajo la carpeta, deshabilitadas

- [ ] **`securityupdate`** — Solo actualizaciones de seguridad
  <br>`telemetry` · admin · excluyente: `update-policy` · fuera de presets
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings" /v BranchReadinessLevel`
    <br>esperado: REG_DWORD 0x14 (20)
  - `registry-dword` → `reg query "HKLM\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings" /v DeferFeatureUpdatesPeriodInDays`
    <br>esperado: REG_DWORD 0x16d (365)

- [ ] **`resetsecuritypolicy`** — Restablecer la política de seguridad local
  <br>`tools` · admin · **reinicio** · fuera de presets
  - `run` → `(operación de un solo paso)`
    <br>esperado: termina con código 0; nada que leer después


## Pasada 4 — irreversible

El motor no registra entrada de recuperación porque no hay vuelta atrás: reinstalar exige el paquete original, que ya no está. **Sólo sobre una instantánea desechable**, y al final del todo.

6 tweaks.

- [ ] **`aiappxpackages`** — Desinstalar los paquetes de IA de Windows
  <br>`debloat` · admin · fuera de presets
  - `appx-remove` → `powershell -NoProfile -Command "Get-AppxPackage 'Microsoft.CoPilot' | Select-Object -ExpandProperty Name"`
    <br>esperado: sin resultados
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\Microsoft.CoPilot"`
    <br>esperado: la clave existe
  - `appx-remove` → `powershell -NoProfile -Command "Get-AppxPackage 'Microsoft.Windows.Ai.Copilot.Provider' | Select-Object -ExpandProperty Name"`
    <br>esperado: sin resultados
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\Microsoft.Windows.Ai.Copilot.Provider"`
    <br>esperado: la clave existe
  - `appx-remove` → `powershell -NoProfile -Command "Get-AppxPackage 'Microsoft.Copilot' | Select-Object -ExpandProperty Name"`
    <br>esperado: sin resultados
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\Microsoft.Copilot"`
    <br>esperado: la clave existe
  - `appx-remove` → `powershell -NoProfile -Command "Get-AppxPackage 'Microsoft.WindowsAiFoundation' | Select-Object -ExpandProperty Name"`
    <br>esperado: sin resultados
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\Microsoft.WindowsAiFoundation"`
    <br>esperado: la clave existe
  - `appx-remove` → `powershell -NoProfile -Command "Get-AppxPackage 'Microsoft.Windows.Recall' | Select-Object -ExpandProperty Name"`
    <br>esperado: sin resultados
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\Microsoft.Windows.Recall"`
    <br>esperado: la clave existe

- [ ] **`aifiles`** — Eliminar archivos de IA
  <br>`debloat` · admin · fuera de presets
  - `delete-path` → `powershell -NoProfile -Command "Test-Path '%ProgramFiles%\WindowsApps\Microsoft.Copilot*'"`
    <br>esperado: False
  - `delete-path` → `powershell -NoProfile -Command "Test-Path '%ProgramFiles%\WindowsApps\Microsoft.Windows.Ai*'"`
    <br>esperado: False
  - `delete-path` → `powershell -NoProfile -Command "Test-Path '%LocalAppData%\Packages\Microsoft.Copilot*'"`
    <br>esperado: False
  - `delete-path` → `powershell -NoProfile -Command "Test-Path '%LocalAppData%\Packages\Microsoft.Windows.Ai*'"`
    <br>esperado: False
  - `delete-path` → `powershell -NoProfile -Command "Test-Path '%SystemRoot%\SystemApps\Microsoft.Windows.Copilot*'"`
    <br>esperado: False

- [ ] **`edge`** — Eliminar Edge
  <br>`debloat` · admin · fuera de presets
  - `run` → `(operación de un solo paso)`
    <br>esperado: termina con código 0; nada que leer después

- [ ] **`microsoftstore`** — Eliminar Microsoft Store
  <br>`debloat` · admin · fuera de presets
  - `appx-remove` → `powershell -NoProfile -Command "Get-AppxPackage '*Microsoft.WindowsStore*' | Select-Object -ExpandProperty Name"`
    <br>esperado: sin resultados

- [ ] **`onedrive`** — Desinstalar OneDrive
  <br>`debloat` · admin · fuera de presets
  - `migrate-folder` → `powershell -NoProfile -Command "Get-ChildItem -Recurse '%USERPROFILE%' | Measure-Object | % Count"`
    <br>esperado: los archivos están en %USERPROFILE% y %USERPROFILE%\OneDrive ya no existe — comprobar a mano, y antes que nada que no haya archivos sólo-en-nube
  - `run` → `(operación de un solo paso)`
    <br>esperado: termina con código 0; nada que leer después

- [ ] **`widgets`** — Eliminar Widgets
  <br>`debloat` · admin · fuera de presets
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\MicrosoftWindows.Client.WebExperience_cw5n1h2txyewy"`
    <br>esperado: la clave existe
  - `appx-remove` → `powershell -NoProfile -Command "Get-AppxPackage '*WebExperience*' | Select-Object -ExpandProperty Name"`
    <br>esperado: sin resultados
  - `appx-deprovision` → `reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Appx\AppxAllUserStore\Deprovisioned\MicrosoftWindows.Client.WebExperience_cw5n1h2txyewy"`
    <br>esperado: la clave existe


## Después de las cuatro pasadas

### Reinicio

Estos 18 sólo surten efecto al reiniciar, así que su comprobación
va después de un reinicio completo, no justo tras aplicarlos:

- [ ] `classicmenu` — Restaurar menú contextual clásico
- [ ] `mpo` — Desactivar superposición multiplano (MPO)
- [ ] `numlockstartup` — Desactivar Bloq Num al iniciar
- [ ] `taskbarleft` — Mover los iconos de la barra de tareas a la izquierda
- [ ] `utctime` — Establecer el reloj del sistema en UTC
- [ ] `verboselogon` — Activar inicio de sesión detallado
- [ ] `coreisolation` — Desactivar aislamiento del núcleo
- [ ] `faststartup` — Desactivar Inicio rápido
- [ ] `hags` — Desactivar HAGS
- [ ] `ipv6` — Establecer IPv4 como preferido
- [ ] `wpbt` — Desactivar tabla binaria de la plataforma Windows (WPBT)
- [ ] `hyperv` — Desactivar Hyper-V
- [ ] `mediaplayer` — Desactivar Media Player
- [ ] `iexplorer` — Desactivar Internet Explorer
- [ ] `faxscan` — Desactivar Fax y Escáner
- [ ] `recall` — Eliminar Recall
- [ ] `manualservicesfull` — Servicios a manual — lista completa sin filtrar
- [ ] `resetsecuritypolicy` — Restablecer la política de seguridad local

### Presets

- [ ] `basic` — aplicar sobre instantánea limpia, comprobar que la lista de
      *dropped* que muestra la UI coincide con lo que excluye `resolvePreset`.
- [ ] `strict` — ídem.
- [ ] `extreme` — ídem. En v1.0.1 este preset desinstalaba Store, OneDrive y
      Edge sin avisar; aquí esos 17 ids están fuera de los presets, así que lo
      que se comprueba es justamente que **no** los toque.

### App Installer

El plan se calcula sin tocar la máquina, así que lo que falta por probar es la
ejecución real:

- [ ] Instalar 2–3 apps por **winget** y comprobar que llegan.
- [ ] Instalar 1–2 por **Chocolatey**.
- [ ] Una app que no exista en el gestor elegido: la página debe decir de
      antemano que no se puede y por qué, sin lanzar nada.
- [ ] Actualización masiva (`winget upgrade --all`).

### Unattended Setup

- [ ] Generar `autounattend.xml` y validarlo contra el esquema.
- [ ] Comprobar que los 118 ajustes que se renderizan están, y que `onedrive` y
      `aifiles` se nombran como omitidos en vez de desaparecer sin más.
- [ ] Opcional, y es la prueba de verdad: instalar Windows con ese XML.

### Recuperación

- [ ] Deshacer todo lo reversible desde la página de Recuperación y confirmar que
      la máquina vuelve al estado de la instantánea inicial.
- [ ] Comprobar que los 6 irreversibles **no** aparecen como deshacibles.

## Cuando termine

Queda el changelog, que es la otra mitad de la fase 8. Y el aviso de siempre:
hay dos commits con `BREAKING CHANGE`, así que `npm run release` propondrá un
salto mayor.
