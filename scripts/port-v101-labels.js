#!/usr/bin/env node
/**
 * Ports the tweak labels and descriptions from redrum-optimizer-v1.0.1.
 *
 * The catalogue refers to every tweak by an i18n key (`tweaks.<id>.label`), and
 * there are 120 of them. Writing those strings by hand would mean inventing
 * names for tweaks that already have them, in English only, and losing the nine
 * other languages v1.0.1 shipped.
 *
 * They are derivable instead. `MainPage.astro` maps each `inputId` to the i18n
 * key its title and description came from, and `i18n/locales/*.json` holds those
 * strings per language. Joining the two gives the real labels, in every language
 * the original had, with no transcription.
 *
 * Output goes into `src/renderer/src/locales/<lang>/optimizer.json`, merged with
 * whatever is already there, so the hand-written page strings are preserved.
 *
 * Usage:
 *   node scripts/port-v101-labels.js <path-to-v1.0.1-repo> [--write]
 */

const { readFileSync, writeFileSync, existsSync, readdirSync } = require('fs')
const { execFileSync } = require('child_process')
const { join } = require('path')

const SRC = process.argv[2]
const WRITE = process.argv.includes('--write')

if (!SRC) {
  console.error('usage: node scripts/port-v101-labels.js <path-to-v1.0.1-repo> [--write]')
  process.exit(2)
}

const LOCALES = join(__dirname, '..', 'src', 'renderer', 'src', 'locales')

/**
 * Tweak ids whose v1.0.1 label is missing or useless, with ours instead.
 *
 * `dnsautomatic` is new in this port — v1.0.1 offered five DNS providers and no
 * way back to DHCP. The other three are the entries split out of a v1.0.1 tweak
 * that bundled a destructive step into something else, so they never had a name
 * of their own.
 */
const OWN_LABELS = {
  dnsautomatic: {
    en: { label: 'Automatic (DHCP)', description: 'Use whatever DNS servers the network provides' },
    es: {
      label: 'Automático (DHCP)',
      description: 'Usar los servidores DNS que proporcione la red'
    }
  },
  manualservicesfull: {
    en: {
      label: 'Set services to manual — full unfiltered list',
      description:
        'All 190 services exactly as v1.0.1 applied them, including VSS, PlugPlay and the UAC prompt service'
    },
    es: {
      label: 'Servicios a manual — lista completa sin filtrar',
      description:
        'Los 190 servicios tal como los aplicaba v1.0.1, incluidos VSS, PlugPlay y el servicio de los avisos de UAC'
    }
  },
  resetsecuritypolicy: {
    en: {
      label: 'Reset local security policy to Windows defaults',
      description:
        'Resets password, lockout, audit and user-rights policy. Ran silently inside v1.0.1’s default-updates option'
    },
    es: {
      label: 'Restablecer la política de seguridad local',
      description:
        'Restablece contraseñas, bloqueo, auditoría y derechos de usuario. En v1.0.1 se ejecutaba oculto dentro de la opción de updates por defecto'
    }
  },
  /**
   * v1.0.1 called this "Remove Copilot" because its tweak also uninstalled the
   * Appx package. This port moved that half into `aiappxpackages` so a preset
   * cannot uninstall an app irreversibly, so the old label would now promise
   * something this tweak does not do.
   */
  copilot: {
    en: {
      label: 'Disable Copilot',
      description:
        'Blocks Copilot by policy and removes its taskbar button. Uninstalling the app itself is a separate tweak'
    },
    es: {
      label: 'Desactivar Copilot',
      description:
        'Bloquea Copilot por política y quita su botón de la barra de tareas. Desinstalar la app es un ajuste aparte'
    }
  },
  /** The v1.0.1 list minus the services the app itself depends on. */
  manualservices: {
    en: {
      label: 'Set services to manual — filtered',
      description:
        'Starts services on demand instead of at boot. Excludes 26 services Windows and this app cannot work without'
    },
    es: {
      label: 'Servicios a manual — filtrado',
      description:
        'Inicia los servicios cuando se necesitan en vez de al arrancar. Excluye 26 servicios sin los que Windows y esta app no funcionan'
    }
  },
  /** v1.0.1 moved and deleted the folder; this port does not. */
  onedrive: {
    en: {
      label: 'Uninstall OneDrive',
      description:
        'Moves your files out of the OneDrive folder first, and refuses to start if any of them exist only in the cloud'
    },
    es: {
      label: 'Desinstalar OneDrive',
      description:
        'Primero mueve tus archivos fuera de la carpeta de OneDrive, y se niega a empezar si alguno existe solo en la nube'
    }
  },
  /** No longer resets the whole local security policy — that is its own tweak. */
  defaultupdate: {
    en: {
      label: 'Windows Update: default settings',
      description: 'Removes the update policies this app or another tool set'
    },
    es: {
      label: 'Windows Update: configuración por defecto',
      description:
        'Quita las políticas de actualización que haya puesto esta app u otra herramienta'
    }
  },
  aiappxpackages: {
    en: {
      label: 'Uninstall the Windows AI app packages',
      description: 'Removes Copilot, Recall and the AI Foundation packages for every user'
    },
    es: {
      label: 'Desinstalar los paquetes de IA de Windows',
      description: 'Quita Copilot, Recall y los paquetes de AI Foundation para todos los usuarios'
    }
  }
}

/**
 * Strings that have no v1.0.1 counterpart, because v1.0.1 never said these
 * things.
 *
 * Three groups. The tweak descriptions belong to entries the original shipped
 * with no explanation at all — and they are exactly the ones where the
 * consequence is not obvious from the name, which is why this port rates them
 * medium or worse. The DNS descriptions exist because which resolver you pick is
 * a real choice and v1.0.1 offered five of them with no guidance. The
 * `mappedReason` strings explain why a v1.0.1 tool is a link to another page
 * here rather than a switch.
 */
const EXTRA_STRINGS = {
  en: {
    'tweaks.recall.description':
      'Removes the Recall feature and blocks it by policy, so a Windows update cannot turn it back on',
    'tweaks.aifiles.description':
      'Deletes the Copilot and Windows AI payloads from disk. Cannot be undone without a Windows repair install',
    'tweaks.balanced.description': "Windows' default plan — the one to come back to",
    'tweaks.highperformance.description':
      'Keeps the CPU at higher clocks. On a laptop this costs noticeable battery life',
    'tweaks.ultimateperformance.description':
      'Removes most idle power saving. Hidden on consumer Windows; this adds it first',
    'tweaks.googleupdates.description':
      'Chrome stops updating itself, which means it stops receiving security fixes',
    'tweaks.adobeupdates.description':
      'Stops the Adobe updater service and its scheduled task running in the background',
    'tweaks.disableupdate.description':
      'Stops Windows Update completely. No security patches will be installed until you turn it back on',
    'tweaks.adobetelemetry.description':
      "Blocks Adobe's telemetry and licensing endpoints in the hosts file. May break Creative Cloud sign-in",
    'tweaks.powershelltelemetry.description':
      'Opts every account on this PC out of PowerShell telemetry, not just yours',

    'tweaks.googledns.description': '8.8.8.8 — fast and reliable, but queries go to Google',
    'tweaks.cloudflaredns.description': '1.1.1.1 — fastest in most regions, no query logging',
    'tweaks.quad9dns.description':
      '9.9.9.9 — blocks known malicious domains, run by a Swiss non-profit',
    'tweaks.opendns.description': '208.67.222.222 — Cisco, with optional content filtering',
    'tweaks.adguardns.description': '94.140.14.14 — blocks ads and trackers at the DNS level',

    'tweaks.cleantemp.mappedReason':
      'Handled by the Cleaner, with exclusion rules and a deletion log',
    'tweaks.cleanmgr.mappedReason': 'Handled by Disk Maintenance, where you choose what to clean',
    'tweaks.emptyrecycle.mappedReason':
      'Handled by the Cleaner, which shows what it will empty first',
    'tweaks.browserhistory.mappedReason':
      'Handled by the Browser Cleaner, which checks the browser is closed first',
    'tweaks.sfc.mappedReason': 'Handled by Disk Repair, with live progress',
    'tweaks.dism.mappedReason': 'Handled by Disk Repair, with live progress',
    'tweaks.resetnetwork.mappedReason': 'Handled by Network Cleanup, which shows what it resets'
  },
  es: {
    'tweaks.recall.description':
      'Quita la función Recall y la bloquea por política, para que una actualización de Windows no la vuelva a activar',
    'tweaks.aifiles.description':
      'Borra del disco los archivos de Copilot y de la IA de Windows. No se puede deshacer sin reparar la instalación de Windows',
    'tweaks.balanced.description': 'El plan por defecto de Windows: el que sirve para volver atrás',
    'tweaks.highperformance.description':
      'Mantiene la CPU a frecuencias más altas. En un portátil cuesta batería de forma notable',
    'tweaks.ultimateperformance.description':
      'Quita casi todo el ahorro de energía en reposo. Está oculto en Windows de consumo; esto lo añade primero',
    'tweaks.googleupdates.description':
      'Chrome deja de actualizarse solo, lo que significa que deja de recibir parches de seguridad',
    'tweaks.adobeupdates.description':
      'Para el servicio actualizador de Adobe y su tarea programada en segundo plano',
    'tweaks.disableupdate.description':
      'Detiene Windows Update por completo. No se instalará ningún parche de seguridad hasta que lo vuelvas a activar',
    'tweaks.adobetelemetry.description':
      'Bloquea en el fichero hosts los dominios de telemetría y licencias de Adobe. Puede romper el inicio de sesión de Creative Cloud',
    'tweaks.powershelltelemetry.description':
      'Excluye de la telemetría de PowerShell a todas las cuentas del equipo, no solo a la tuya',

    'tweaks.googledns.description': '8.8.8.8 — rápido y fiable, pero las consultas van a Google',
    'tweaks.cloudflaredns.description':
      '1.1.1.1 — el más rápido en la mayoría de regiones, sin registro de consultas',
    'tweaks.quad9dns.description':
      '9.9.9.9 — bloquea dominios maliciosos conocidos, lo gestiona una fundación suiza',
    'tweaks.opendns.description': '208.67.222.222 — de Cisco, con filtrado de contenido opcional',
    'tweaks.adguardns.description': '94.140.14.14 — bloquea anuncios y rastreadores a nivel de DNS',

    'tweaks.cleantemp.mappedReason':
      'Lo hace el Limpiador, con reglas de exclusión y registro de borrado',
    'tweaks.cleanmgr.mappedReason': 'Lo hace Mantenimiento de disco, donde eliges qué limpiar',
    'tweaks.emptyrecycle.mappedReason': 'Lo hace el Limpiador, que antes muestra qué va a vaciar',
    'tweaks.browserhistory.mappedReason':
      'Lo hace el Limpiador de navegadores, que antes comprueba que el navegador está cerrado',
    'tweaks.sfc.mappedReason': 'Lo hace el Reparador de disco, con progreso en vivo',
    'tweaks.dism.mappedReason': 'Lo hace el Reparador de disco, con progreso en vivo',
    'tweaks.resetnetwork.mappedReason': 'Lo hace Limpieza de red, que muestra qué restablece'
  }
}

// ─── v1.0.1 id → i18n key, from the markup ────────────────────────────────────
/**
 * Each control in `MainPage.astro` carries both its `inputId` and the `t[...]`
 * keys its title and description came from, in one of two shapes: attributes on
 * a `ScriptToggle`, or object properties inside a group's `scripts` array.
 */
function readKeyMap() {
  const astro = readFileSync(join(SRC, 'app', 'src', 'components', 'MainPage.astro'), 'utf8')
  const map = new Map()

  // Attribute form: title={t["x"]} … inputId="y" (either order).
  for (const block of astro.split(/<(?=ScriptToggle|ScriptRadio|AppToggle)/)) {
    const id = block.match(/inputId="([^"]+)"/)
    if (!id) continue
    const title = block.match(/title=\{t\["([^"]+)"\]\}/)
    const desc = block.match(/description=\{t\["([^"]+)"\]\}/)
    if (title && !map.has(id[1])) {
      map.set(id[1], { label: title[1], description: desc ? desc[1] : null })
    }
  }

  // Object form: { title: t["x"], inputId: "y", description: t["z"] }
  for (const entry of astro.matchAll(/\{[^{}]*inputId:\s*"([^"]+)"[^{}]*\}/gs)) {
    const id = entry[1]
    const title = entry[0].match(/title:\s*t\["([^"]+)"\]/)
    const desc = entry[0].match(/description:\s*t\["([^"]+)"\]/)
    if (title && !map.has(id)) {
      map.set(id, { label: title[1], description: desc ? desc[1] : null })
    }
  }

  return map
}

// ─── Strings per language ─────────────────────────────────────────────────────
function readSourceLocales() {
  const dir = join(SRC, 'app', 'src', 'i18n', 'locales')
  const locales = {}
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.json')) continue
    locales[file.replace('.json', '')] = JSON.parse(readFileSync(join(dir, file), 'utf8'))
  }
  return locales
}

/**
 * v1.0.1 ids that this app maps to an existing page. They are not tweaks here,
 * but the Optimizer still names them — so their labels are needed, and v1.0.1
 * already has them translated.
 */
function mappedToolIds() {
  const src = readFileSync(
    join(__dirname, '..', 'src', 'shared', 'tweaks', 'tools-mapping.ts'),
    'utf8'
  )
  return [...src.matchAll(/v101Id: '([a-z0-9]+)'/g)].map((m) => m[1])
}

/** Tweak ids the catalogue actually ships, read from the generated catalogue. */
function catalogueIds() {
  const dir = join(__dirname, '..', 'src', 'shared', 'tweaks', 'catalog')
  const ids = new Set()
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue
    const src = readFileSync(join(dir, file), 'utf8')
    for (const m of src.matchAll(/^\s{2,4}id: '([a-z0-9]+)',$/gm)) ids.add(m[1])
    // network.ts builds its ids from a list rather than writing them inline.
    for (const m of src.matchAll(/^\s+id: '([a-z0-9]+)',$/gm)) ids.add(m[1])
  }
  return ids
}

// ─── Build ────────────────────────────────────────────────────────────────────
const keyMap = readKeyMap()
const sources = readSourceLocales()
const ids = new Set([...catalogueIds(), ...mappedToolIds()])

console.log(`catalogue ids: ${ids.size}  v1.0.1 key map: ${keyMap.size}`)
console.log(`source languages: ${Object.keys(sources).sort().join(', ')}`)

const missing = []
const perLanguage = {}

for (const [lang, strings] of Object.entries(sources)) {
  // Only languages this app already ships; the rest are handled by the
  // translation pass, which needs the English keys to exist first.
  if (!existsSync(join(LOCALES, lang))) {
    console.log(`  (skipping ${lang}: not a language this app ships)`)
    continue
  }
  const out = {}
  for (const id of [...ids].sort()) {
    const own = OWN_LABELS[id]?.[lang]
    if (own) {
      out[`tweaks.${id}.label`] = own.label
      if (own.description) out[`tweaks.${id}.description`] = own.description
      continue
    }
    const keys = keyMap.get(id)
    const label = keys ? strings[keys.label] : undefined
    if (typeof label !== 'string' || !label.trim()) {
      if (lang === 'en') missing.push(id)
      continue
    }
    out[`tweaks.${id}.label`] = label.trim()
    const description = keys.description ? strings[keys.description] : undefined
    if (typeof description === 'string' && description.trim()) {
      out[`tweaks.${id}.description`] = description.trim()
    }
  }
  // Our own strings last, so they win over anything the source happened to have
  // under the same key.
  Object.assign(out, EXTRA_STRINGS[lang] ?? {})
  perLanguage[lang] = out
}

const englishCount = Object.keys(perLanguage.en ?? {}).length
console.log(`\nlabels per language:`)
for (const [lang, out] of Object.entries(perLanguage).sort()) {
  console.log(`  ${lang}  ${Object.keys(out).length} keys`)
}

if (missing.length) {
  /**
   * Fatal. A tweak with no label renders its own i18n key in the UI — the user
   * would see `tweaks.coreisolation.label` where a name should be. Better to
   * fail the generation and add the string to OWN_LABELS.
   */
  console.error(`\n${missing.length} tweak(s) have no English label:`)
  for (const id of missing) console.error(`  ! ${id}`)
  console.error('\nAdd them to OWN_LABELS in this script.')
  process.exit(1)
}

if (!WRITE) {
  console.log(`\n(dry run — pass --write to merge ${englishCount} keys into the locale files)`)
  process.exit(0)
}

const written = []
for (const [lang, out] of Object.entries(perLanguage)) {
  const path = join(LOCALES, lang, 'optimizer.json')
  // Merged, not replaced: the page's own strings live in the same namespace and
  // are hand-written.
  const existing = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}
  writeFileSync(path, JSON.stringify({ ...existing, ...out }, null, 2) + '\n', 'utf8')
  written.push(path)
}

execFileSync(
  process.execPath,
  [require.resolve('prettier/bin/prettier.cjs'), '--write', ...written],
  { stdio: 'inherit' }
)
console.log(`\nwrote ${written.length} locale file(s)`)
