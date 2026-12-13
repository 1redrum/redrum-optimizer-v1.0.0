# Plan de integración — v1.0.1 → v1.0.0

> ## Estado al 2026-12-13
>
> Rama de trabajo: `feat/integracion-v1.0.1` (subida a GitHub, árbol limpio).
>
> | Fase | Estado |
> |---|---|
> | 0 — Red de seguridad (git, baseline) | hecha |
> | 1 — Catálogo: 120 tweaks, 350 apps, autounattend, fusión del Debloater | hecha |
> | 2 — Motor, lector de estado, 5 escritores, capa IPC | hecha |
> | 3 — OptimizerPage + panel de licencia + paleta de marca | hecha |
> | 4 — App Installer (350 apps × choco/winget) | hecha |
> | 5 — Unattended Setup (UI del generador) | hecha |
> | 6 — Rediseño de navegación y pulido | hecha |
> | 7 — i18n: `hardening.json` en los 30 idiomas | hecha |
> | 8 — Cierre: `npm run check`, prueba manual en Windows, changelog | **en curso** — `npm run check` verde y protocolo escrito; falta ejecutarlo y el changelog |
>
> **Lo que ya funciona:** `npm run check` pasa entero — 3875 tests en verde, 0
> fallos (3731 antes de la fase 7; las 144 nuevas son el barrido de locales que
> se describe abajo). Los 7 fallos que arrastraba la rama están resueltos: dos
> eran restos del rebrand en los **tests** (`registry-backups` esperaba "Relaunch Kudu",
> `build-portable-zip` esperaba `Kudu-Portable-*.zip`, y en ambos el código ya
> decía REDRUM), y los otros cinco describían la implementación de
> `electron-updater` que se quitó a propósito: 1.0.0 es una versión única sin
> canal de actualización, así que `auto-updater.ts` conserva sus funciones
> exportadas pero no comprueba, descarga ni instala nada. La suite nueva fija
> eso: que no se toque `electron-updater` por ninguna vía, que cada entrada
> avise en vez de callarse, y que no quede ningún temporizador. Con el updater
> desactivado, `appimage-launchers.ts` se quedó sin nadie que lo llamara salvo
> su propio test, y se elimina.
>
> La fase 4 añade `services/app-installer.ts` (plan puro + ejecución por
> winget/choco), su capa IPC y `AppInstallerPage` en `/installer`. El plan se
> calcula sin tocar la máquina, así que la página puede decir de antemano qué
> app no se puede instalar y por qué.
>
> **Poda posterior a la fase 6 (petición del usuario).** Se eliminan ocho
> páginas enteras, no sólo del menú: las cinco de Limpieza de archivos
> (Revisión de Descargas, Buscador de duplicados, Buscador de archivos grandes,
> Limpiador de carpetas vacías, Destructor de archivos) y tres más —
> Mantenimiento del disco (una página para un solo botón), Historial de
> almacenamiento (capturas manuales) y Espacio de aplicaciones (lo cubren el
> Desinstalador y el Limpiador). De 33 rutas a 25, y la barra lateral cabe sin
> desplazarse. Almacenamiento deja de tener submenú.
>
> También se saca a i18n lo que el proceso principal mandaba escrito en inglés
> y nunca pasó por traducción: los 57 ajustes del Escudo de privacidad y las 146
> descripciones del catálogo de bloatware. El proceso principal las sigue
> mandando en inglés como `defaultValue`, porque la CLI no tiene renderer; el
> renderer las resuelve por id contra `hardening.json`.
>
> **Fase 7 (hecha).** Los 203 textos — los 57 ajustes del Escudo de privacidad,
> con rótulo y descripción, más las 146 descripciones del catálogo de bloatware —
> están traducidos a los 28 idiomas que faltaban, sin pasar por
> `scripts/translate.js` ni por una `OPENAI_API_KEY`: los tradujo Claude
> directamente y se fusionaron con un script posicional, de modo que cada fichero
> conserva intactas el resto de sus claves. Ninguno cae ya en el inglés. Conviene
> saber que los idiomas son **30, no 32**: `src/renderer/src/locales` tiene 30
> carpetas, y las tablas de este documento que dicen 32 vienen del análisis
> inicial, no del repositorio.
>
> `hardening.test.ts` pasa de comprobar sólo inglés y español a barrer las 30
> carpetas: por cada idioma verifica que no falte ningún ajuste ni paquete, que
> ninguna descripción siga siendo la inglesa y que no sobre ninguna clave. Son
> 150 pruebas donde antes había 6, así que un idioma nuevo queda cubierto en
> cuanto aparece su carpeta, y uno que se quede en el *fallback* inglés falla.
> Los rótulos se excluyen de la comprobación de traducción a propósito: varios
> son nombres de producto (`Cortana`, `Microsoft Copilot`, `Click To Do`,
> `Windows Recall`) y son iguales en todos los idiomas.
>
> Enlaces rotos corregidos de camino: `/privacy-shield` y `/network-cleanup` en
> `tools-mapping.ts` nunca existieron, y el catch-all de React Router los mandaba
> a Inicio. Los plurales del Modo de juego usaban `_plural`, que i18next 26 no
> resuelve. Tres tests nuevos (`navigation.test.ts`, `hardening.test.ts`) cierran
> esas puertas.
>
> La fase 6 reorganiza la barra lateral en cuatro grupos con título —
> **Optimize**, **Clean & Protect**, **Manage**, con Inicio suelto arriba — y
> sube Unattended Setup a Optimize, junto a Optimizer y Bloatware Remover: las
> tres páginas portadas de v1.0.1 comparten modelo (elegir ajustes declarativos,
> revisar, aplicar) y estaba enterrada bajo Software, donde se leía como un
> gestor de paquetes. También limpia lo que apuntaba a páginas que ya no
> existen: cinco entradas de `page-experiences.ts` y tres contadores de badge
> (`/threat-monitor`, `/cve`, `/breach-monitor`, `/cloud`,
> `/performance-diagnostics`). `/optimizer` no tenía entrada de experiencia, así
> que su cabecera salía sin el rótulo de familia ni los tres pasos que sí
> muestran sus dos páginas hermanas; ahora las 33 rutas tienen experiencia y no
> sobra ninguna. El centinela `KUDU_SYSTEM_PROTECTION_DISABLED` del aviso 7 pasa
> a `REDRUM_`. En las tres páginas nuevas, los filtros del Optimizer van dentro
> de una tarjeta como los presets, el estado de carga dice qué está leyendo en
> vez de girar en silencio, y los dos estados vacíos ofrecen quitar los filtros
> en vez de dejar al usuario encallado.
>
> La fase 5 añade `shared/tweaks/script.ts`, que convierte los ajustes
> declarativos en el PowerShell del primer inicio, y `UnattendedPage` en
> `/unattended`. 118 de los 120 ajustes se renderizan; `onedrive` y `aifiles`
> quedan fuera a propósito, porque mueven o borran archivos y las
> comprobaciones que hacen eso seguro viven en el motor. La página los nombra
> en vez de callarlos. El renderer nunca envía PowerShell: manda ids y el
> proceso principal escribe el guion. Los validadores que antes estaban
> duplicados viven ahora en `shared/tweaks/validation.ts`, una sola copia para
> el motor, los writers y el generador.
>
> **Fase 8 (en curso).** El protocolo de la prueba manual está en
> [`PRUEBA-MANUAL-FASE-8.md`](PRUEBA-MANUAL-FASE-8.md), y se **genera** desde el
> catálogo con `npx tsx scripts/phase8-checklist.ts`: escribirlo a mano era
> garantizar que se desviara en cuanto se añadiera o renombrara un tweak. Para
> cada uno de los 120 lleva su id, grupo, riesgo, si pide elevación o reinicio, y
> el comando concreto que confirma el cambio en la máquina con el valor que se
> espera ver — derivado de sus acciones declarativas, no transcrito. Va en cuatro
> pasadas por riesgo (35 bajo, 67 medio, 12 alto, 6 irreversible), porque a partir
> de medio el motor exige punto de restauración y los irreversibles sólo deben
> tocarse sobre una instantánea desechable. `phase8-checklist.test.ts` lo trata
> como un snapshot: si el catálogo cambia y nadie regenera el documento, falla.
>
> Pendiente: **ejecutarlo en la máquina de pruebas** y el changelog.
>
> **Lo que NO se ha probado todavía:** ningún tweak se ha aplicado a una
> máquina Windows real, y no se ha instalado ninguna app de verdad: el
> instalador está verificado por tests y por la vista previa, no contra winget
> ni Chocolatey reales. Todo está verificado por tests y por la vista previa de
> producto (`npm run dev:ui`, datos de muestra, no toca el sistema). La
> verificación real necesita `npm run dev` y una máquina de pruebas.
>
> **Para ver la UI sin tocar el equipo:**
> `npm run dev:ui` → http://127.0.0.1:5186/ui-preview.html
> `#/optimizer` y `#/installer` para las páginas nuevas, `?onboarding=1` para
> el asistente de bienvenida, `?theme=light` para el modo claro.
>
> **Generadores del port** (idempotentes, se re-ejecutan contra el checkout de
> v1.0.1 que está en el Escritorio):
> ```
> node scripts/port-v101-tweaks.js  <ruta-v1.0.1> --write
> node scripts/port-v101-apps.js    <ruta-v1.0.1> --write
> node scripts/port-v101-labels.js  <ruta-v1.0.1> --write
> ```
>
> **Decisiones que conviene no revisar desde cero:** la sección 6 (lo que no se
> porta y por qué), la 7 (avisos técnicos) y el denylist de `manualservices` en
> `src/shared/tweaks/catalog/services.ts`.


Fecha del análisis: 2026-12-08
Base definitiva: **redrum-optimizer-v1.0.0**
Referencia (no se modifica): **redrum-optimizer-v1.0.1**

---

## 1. Comparación de arquitecturas

| | v1.0.0 (base) | v1.0.1 (referencia) |
|---|---|---|
| Origen | Fork de **Kudu** | Fork de **WinScript** |
| Runtime | Electron + Node 22+ | Tauri 2 (Rust) |
| UI | React 19 + Vite + Tailwind 4 + TypeScript | Astro 7 + HTML/CSS + TS suelto |
| Routing | react-router (38 páginas) | tabs con `data-tab` (10 tabs) |
| Estado | zustand (43 stores) | DOM + `document.getElementById` |
| Backend | 168 servicios + 87 módulos IPC en el main | `Command.create` del plugin shell |
| Modelo de acción | **ejecuta** operaciones, lee estado actual, revierte | **genera un `.ps1`** y lo lanza en una ventana nueva |
| i18n | 32 idiomas × 33 namespaces | 10 idiomas, 1 fichero plano |
| Tamaño | 1.669 ficheros, 283k líneas (539 `.ts/.tsx`, 149k líneas en `src/`) | ~2.550 líneas de UI + 150KB de datos |
| Estado actual | `npm run typecheck` → **exit 0** | — |

**Conclusión:** son incompatibles a nivel de código. Nada de la UI de v1.0.1 es
reutilizable. Lo que sí es 100% portable son **los datos**: los tweaks son arrays de
comandos PowerShell/`reg add`, y el catálogo de apps son pares `id → paquete`.

### Por qué portar mejora el resultado, no sólo lo mueve

v1.0.1 concatena todo lo seleccionado en un único `.ps1`, lo escribe en `%TEMP%` y lo
lanza con `start powershell -File`. Consecuencias: todo o nada, sin progreso, sin saber
qué tweak falló, sin estado actual y sin forma de revertir.

v1.0.0 ya tiene la infraestructura para hacerlo bien:

- `services/exec-utf8.ts` → `execTracked`, `psUtf8`, `execNativeUtf8` (PowerShell con
  UTF-8, timeouts, procesos rastreados y matables)
- `services/restore-point.ts` → `createRestorePoint`, detecta Protección del Sistema
  desactivada de forma independiente del idioma
- `services/recovery.ts` + `recovery-store.ts` → lectura de estado previo y **deshacer**
  por tweak
- `services/elevation.ts` + `platform/win32/elevation.ts` → `isAdmin()`
- `ipc/privacy-shield.ipc.ts` → patrón `regQueryDword` / `regSetDword`: **lee el valor
  actual** y lo muestra como ON/OFF real
- `services/software-updater.ts` → winget + choco + scoop + npm ya resueltos y parseados

Portando a este modelo, cada tweak pasa a ser: leer estado → aplicar → verificar →
registrar para deshacer.

---

## 2. Inventario completo de v1.0.1 (lo que hay que trasladar)

**129 tweaks** repartidos en los 10 tabs:

| Tab | Tweaks | Contenido |
|---|---|---|
| tools | 9 | cleanmgr, cleantemp, emptyrecycle, dism, sfc, resetnetwork, browserhistory, restorepoint, ~~installmas~~ |
| debloat | 21 + 81 Appx | features de Windows, Windows AI (Copilot/Recall/Paint/Notepad), Store, OneDrive, Edge, Brave, Xbox, widgets |
| privacy | 32 | 21 permisos de apps (cámara, micro, ubicación, contactos…) + bitlocker, cloudsync, activityfeed, biometrics, wpbt… |
| telemetry | 24 | telemetría de Windows/Office/Search + Adobe, NVIDIA, VSCode, PowerShell, CCleaner, Media + política de updates |
| gaming | 6 | optimizaciones ventana/pantalla completa, aceleración de ratón, Game Mode, Game Bar, capturas |
| performance | 22 | 5 presets DNS, 3 planes de energía, HAGS, IPv6, prefetch, Storage Sense, inicio rápido, hibernación, límite de CPU de Defender, aislamiento de núcleo, servicios a manual |
| miscellanous | 15 | menú clásico, MPO, finalizar tarea, apps recientes, galería, barra a la izquierda, hora UTC, NumLock, modo oscuro, extensiones, ficheros ocultos, sticky keys, BSOD detallado, logon detallado |
| install | 350 × 2 | catálogo de apps para Chocolatey y Winget, en 13 categorías |
| script | — | vista previa del `.ps1`, 3 presets (basic/strict/extreme), generador de `autounattend.xml` |

Además: importar/exportar configuración (JSON), 6 accesos directos del sistema
(`ms-settings:`, `devmgmt.msc`, `control`, `SystemPropertiesPerformance`, pagefile,
`msconfig`), y actualización masiva (`choco upgrade all` / `winget upgrade --all`).

---

## 3. Mapa de solapamiento (medido, no estimado)

### Ya existe en v1.0.0 → **adaptar, no duplicar**

| Área | v1.0.0 tiene | v1.0.1 aporta | Acción |
|---|---|---|---|
| Debloat Appx | 112 paquetes | 81 paquetes | **50 ya cubiertos, 31 nuevos** → fusionar en el catálogo existente |
| Privacy / telemetría | 57 tweaks con estado real y revert | 56 tweaks | fusionar; los 21 permisos de apps son nuevos |
| Limpieza y reparación | cleanmgr, temp, papelera, SFC, DISM, reset de red | los mismos 6 | ya cubierto, sólo enlazar desde la nueva UI |
| Gestores de paquetes | winget/choco/scoop/npm (sólo *actualizar*) | catálogo de 350 apps | añadir ruta de **instalación** reutilizando el plumbing |
| Game Bar / GameDVR | parcial (Game Mode) | 6 tweaks gaming | completar |

### No existe en v1.0.0 → **todo nuevo** (verificado con grep en los 539 ficheros)

`Ultimate Performance`, `powercfg` (1 sola referencia), presets DNS, HAGS/`HwSchMode`,
IPv6/`DisabledComponents`, `EnablePrefetcher`, `StorageSense`, `HiberbootEnabled`,
hibernación, `ScanAvgCPULoadFactor` (Defender), `HypervisorEnforcedCodeIntegrity`,
retardo de ratón, `AppsUseLightTheme`, `HideFileExt`, `ShowSuperHidden`,
`RealTimeIsUniversal`, `InitialKeyboardIndicators`, StickyKeys, `VerboseStatus`,
BSOD detallado, `TaskbarAl`, MPO/`OverlayTestMode`, y el generador de `autounattend.xml`.

**Es decir: los 22 tweaks de performance, los 15 de miscellanous y los 6 de gaming son
prácticamente todos nuevos.** Ahí está el grueso del trabajo.

---

## 4. Arquitectura de integración propuesta

Un módulo nuevo, encajado en los patrones que v1.0.0 ya usa:

```
src/shared/
  tweaks/
    types.ts            TweakDef: id, grupo, riesgo, read(), apply(), revert(),
                        requiresAdmin, requiresReboot
    catalog/
      debloat.ts        appx.ts  privacy.ts  telemetry.ts
      gaming.ts         performance.ts  misc.ts  tools.ts
    presets.ts          basic / strict / extreme
    apps-catalog.ts     350 apps × {choco, winget}
    unattend.ts         generador de autounattend.xml

src/main/
  services/tweak-engine.ts      ejecuta en cola, estado por tweak, verifica, registra undo
  services/tweak-registry.ts    lectura de estado actual en lote (1 proceso PS, no 129)
  ipc/tweaks.ipc.ts             scan / apply / revert / preset / export-script
  ipc/app-installer.ipc.ts      install vía winget|choco reutilizando software-updater
  ipc/unattend.ipc.ts

src/renderer/src/
  stores/tweaks-store.ts  stores/app-installer-store.ts
  pages/OptimizerPage.tsx       ← debloat + privacy + telemetry + gaming + performance + misc
  pages/AppInstallerPage.tsx
  pages/UnattendedSetupPage.tsx
  components/tweaks/            TweakRow, TweakGroup, RiskBadge, PresetBar, ApplyDrawer
```

### Decisiones clave

1. **Cada tweak declara `read()`** → la UI muestra el estado real del sistema, no un
   checkbox vacío. Es lo que ya hace `privacy-shield.ipc.ts`.
2. **Cada tweak declara `revert()`** → se registra en `recovery-store` antes de aplicar.
   Esto v1.0.1 no lo tiene en absoluto.
3. **Ejecución por pasos, no un `.ps1` monolítico** → progreso real, y si el tweak 40
   falla los otros 128 siguen. Se reporta exactamente cuál falló y por qué.
4. **Punto de restauración obligatorio** antes de cualquier lote marcado como riesgo
   medio/alto, usando `createRestorePoint` que ya existe.
5. **Elevación**: se comprueba `isAdmin()` antes de aplicar; los tweaks que la necesitan
   se marcan y se agrupan para pedirla una sola vez.
6. **Clasificación de riesgo por tweak** (bajo / medio / alto / irreversible). Los presets
   de v1.0.1 (`extreme` desinstala la Store, OneDrive y Edge) pasan a avisar de forma
   explícita.
7. **Exportar `.ps1` se mantiene como extra**, no como mecanismo principal — útil para
   revisar o replicar en otro PC.

---

## 5. Fases

| # | Fase | Contenido | Verificación |
|---|---|---|---|
| 0 | Red de seguridad | git en v1.0.0 (hecho), rama de trabajo, baseline de `typecheck` + `test` | ambos verdes antes de empezar |
| 1 | Datos | portar los 128 tweaks a `shared/tweaks/catalog` con `read`/`apply`/`revert`/riesgo. Fusionar los 31 Appx nuevos. Catálogo de 350 apps. | tests unitarios por tweak; `validate:rules` |
| 2 | Motor | `tweak-engine`, `tweak-registry`, IPC, undo vía `recovery-store` | tests del motor; dry-run que no toca el sistema |
| 3 | UI base | `OptimizerPage` con grupos, estado real, filtro, presets, cajón de aplicación con progreso. Incluye el panel de **Estado de licencia** (lee `SoftwareLicensingProduct` y enlaza a la activación oficial de Windows), que sustituye a `installmas`. | funciona en `npm run dev` |
| 4 | App Installer | ruta de instalación winget/choco + buscador + 13 categorías + instalación masiva | instalación real de 2-3 apps |
| 5 | Unattended | generador de `autounattend.xml` | XML validado |
| 6 | Rediseño UI | reorganizar la sidebar (38 páginas → grupos coherentes), espaciado, jerarquía, motion, estados vacíos y de carga | capturas antes/después |
| 7 | i18n | nuevos namespaces × 32 idiomas vía `scripts/translate.js` | sin claves huérfanas |
| 8 | Cierre | `npm run check` completo, prueba manual de cada tweak en Windows, changelog | todo verde |

Cada fase termina con `npm run typecheck` + `npm test` en verde antes de pasar a la
siguiente. Si algo rompe una función existente de v1.0.0, se revierte esa fase.

---

## 6. Lo que no voy a portar

**`installmas`** (tab tools) — ejecuta *Microsoft Activation Scripts*, que evita la
activación de licencia de Windows y Office. Es el único de los 129 que queda fuera.
Los otros 128 se portan completos. En su lugar, la fase 3 añade un panel de
**Estado de licencia** que lee la activación real del sistema.

### Tres funciones separadas, no recortadas

A petición del usuario, las tres partes destructivas que v1.0.1 ejecutaba como
efecto secundario de otra cosa se portan completas, pero como entradas propias y
etiquetadas, y fuera de los presets:

| Entrada | Qué recupera | Qué se añade respecto a v1.0.1 |
|---|---|---|
| `onedrive` | la migración de archivos fuera de la carpeta OneDrive | aborta si hay archivos sólo-en-nube; no borra la carpeta hasta verificar que todo llegó; mueve antes de desinstalar |
| `resetsecuritypolicy` | el `secedit /configure` que corría dentro de `defaultupdate` | es un tweak con su nombre real, no una línea oculta en el radio de updates |
| `manualservicesfull` | la lista de 190 servicios sin filtrar | convive con `manualservices`, que es la filtrada; la UI dice qué rompe cada servicio crítico |

---

## 7. Avisos técnicos

- **Extensiones multimedia** (`HEIF`, `HEVC`, `VP9`, `RawImage`, `Webp`, `WebMedia`):
  están entre los 31 Appx nuevos, pero quitarlas rompe miniaturas de fotos y
  reproducción de vídeo. Se incluyen marcadas como riesgo alto y **fuera de los presets**.
- **`coreisolation`** desactiva una protección de seguridad real (HVCI). Riesgo alto,
  con aviso explícito.
- **`limitdefender`** y **`manualservices`** tocan servicios de seguridad y de arranque:
  requieren `revert()` fiable.
- `restore-point.ts` conserva aún el centinela `KUDU_SYSTEM_PROTECTION_DISABLED`; se
  renombra en la fase 6.
- v1.0.0 declara `node >=22` y el entorno tiene Node 24.20.0: compatible.

---

## 8. Estado del repositorio

`redrum-optimizer-v1.0.0` **en GitHub contiene sólo un `README.md`**. Los 1.669 ficheros
/ 283.000 líneas existen únicamente en local. Ya hay un commit baseline local
(`chore: baseline`) para no perder nada. **Falta decidir si se sube a GitHub.**
