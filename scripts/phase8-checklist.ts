/**
 * Genera `docs/PRUEBA-MANUAL-FASE-8.md` a partir del catálogo de tweaks.
 *
 *   npx tsx scripts/phase8-checklist.ts
 *
 * La fase 8 es la prueba manual en una máquina Windows real, y el riesgo de
 * escribirla a mano es que se desvíe del catálogo: un tweak nuevo no aparecería
 * en la lista, y uno renombrado se comprobaría por un id que ya no existe. Por
 * eso la lista se genera. Cada comprobación sale de las acciones declarativas
 * del propio tweak, así que dice exactamente qué mirar en la máquina y con qué
 * comando, sin que nadie lo transcriba.
 *
 * `phase8-checklist.test.ts` vuelve a generar el documento y falla si el que
 * está en el repositorio no coincide, igual que haría un snapshot.
 */

import { writeFileSync } from 'fs'
import { resolve } from 'path'
import { ALL_TWEAKS } from '../src/shared/tweaks/catalog/index'
import type { TweakAction, TweakDef, TweakRisk } from '../src/shared/tweaks/types'
import labels from '../src/renderer/src/locales/es/optimizer.json'

export const OUT = resolve('docs/PRUEBA-MANUAL-FASE-8.md')

const LABELS = labels as Record<string, string>
const label = (t: TweakDef): string => LABELS[`tweaks.${t.id}.label`] ?? t.id

/** Win32 service start types, as `sc qc` prints them. */
const START_TYPE: Record<number, string> = {
  0: '0 BOOT_START',
  1: '1 SYSTEM_START',
  2: '2 AUTO_START',
  3: '3 DEMAND_START (manual)',
  4: '4 DISABLED'
}

const ps = (cmd: string): string => `powershell -NoProfile -Command "${cmd}"`

/**
 * Qué mirar para saber si una acción se aplicó. Devuelve el comando y el valor
 * que se espera ver, no una descripción en prosa: lo que se pega en la consola.
 */
function check(a: TweakAction): { cmd: string; expect: string } {
  switch (a.kind) {
    case 'registry-dword':
      return {
        cmd: `reg query "${a.key}" /v ${a.name}`,
        expect: `REG_DWORD 0x${a.value.toString(16)} (${a.value})`
      }
    case 'registry-string':
      return { cmd: `reg query "${a.key}" /v ${a.name}`, expect: `REG_SZ ${a.value}` }
    case 'registry-delete':
      return { cmd: `reg query "${a.key}" /v ${a.name}`, expect: 'el valor no existe (ERROR)' }
    case 'registry-default':
      return {
        cmd: `reg query "${a.key}" /ve`,
        expect: `(Predeterminado) = ${String(a.value) === '' ? '(vacío)' : String(a.value)}`
      }
    case 'registry-multi-sz':
      return {
        cmd: `reg query "${a.key}" /v ${a.name}`,
        expect: a.values.length ? `REG_MULTI_SZ ${a.values.join('\\0')}` : 'REG_MULTI_SZ vacío'
      }
    case 'appx-deprovision':
      return {
        cmd: `reg query "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Appx\\AppxAllUserStore\\Deprovisioned\\${a.package}"`,
        expect: 'la clave existe'
      }
    case 'service-start':
      return {
        cmd: `sc qc ${a.name}`,
        expect: `START_TYPE = ${START_TYPE[a.start] ?? a.start}; servicio ${a.running ? 'en ejecución' : 'detenido'}`
      }
    case 'task-enabled':
      return {
        cmd: `schtasks /query /tn "${a.name}" /fo list`,
        expect: `Estado: ${a.enabled ? 'Listo' : 'Deshabilitado'}`
      }
    case 'tasks-under':
      return {
        cmd: `schtasks /query /fo list | findstr /i "${a.path}"`,
        expect: `todas las tareas bajo la carpeta, ${a.enabled ? 'habilitadas' : 'deshabilitadas'}`
      }
    case 'power-scheme':
      return { cmd: 'powercfg /getactivescheme', expect: `GUID ${a.guid}` }
    case 'hibernate':
      return {
        cmd: 'powercfg /a',
        expect: a.enabled ? 'Hibernar aparece disponible' : 'Hibernar no aparece disponible'
      }
    case 'appx-remove':
      return {
        cmd: ps(`Get-AppxPackage '${a.pattern}' | Select-Object -ExpandProperty Name`),
        expect: 'sin resultados'
      }
    case 'windows-feature':
      return {
        cmd: ps(`(Get-WindowsOptionalFeature -Online -FeatureName ${a.name}).State`),
        expect: a.enabled ? 'Enabled' : 'Disabled'
      }
    case 'delete-path':
      return { cmd: ps(`Test-Path '${a.path}'`), expect: 'False' }
    case 'dns-servers':
      return {
        cmd: ps('Get-DnsClientServerAddress -AddressFamily IPv4 | Format-Table -AutoSize'),
        expect: a.ipv4.length ? a.ipv4.join(', ') : 'vuelve a DHCP (lista vacía)'
      }
    case 'hosts-block':
      return {
        cmd: 'findstr /c:"REDRUM" %SystemRoot%\\System32\\drivers\\etc\\hosts',
        expect: `bloque delimitado con ${a.domains.length} dominio(s)`
      }
    case 'env-var':
      return {
        cmd:
          a.scope === 'user'
            ? `reg query "HKCU\\Environment" /v ${a.name}`
            : `reg query "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment" /v ${a.name}`,
        expect: `${a.name} = ${a.value}`
      }
    case 'migrate-folder':
      return {
        cmd: ps(`Get-ChildItem -Recurse '${a.to}' | Measure-Object | % Count`),
        expect: `los archivos están en ${a.to} y ${a.from} ya no existe — comprobar a mano, y antes que nada que no haya archivos sólo-en-nube`
      }
    case 'run':
      return {
        cmd: '(operación de un solo paso)',
        expect: 'termina con código 0; nada que leer después'
      }
    default: {
      const never: never = a
      throw new Error(`acción sin comprobación: ${JSON.stringify(never)}`)
    }
  }
}

const RISKS: { risk: TweakRisk; title: string; note: string }[] = [
  {
    risk: 'low',
    title: 'Pasada 1 — riesgo bajo',
    note:
      'Cosméticos o triviales de revertir. Son los únicos que **no** obligan a punto de restauración, ' +
      'así que sirven para estrenar la máquina y comprobar que leer, aplicar y deshacer funcionan.'
  },
  {
    risk: 'medium',
    title: 'Pasada 2 — riesgo medio',
    note:
      'Cambian comportamiento pero revierten limpio. A partir de aquí el motor exige punto de ' +
      'restauración (`restorePointIsMandatory`), y si no lo consigue crear, aborta el lote entero.'
  },
  {
    risk: 'high',
    title: 'Pasada 3 — riesgo alto',
    note:
      'Debilitan una protección real o quitan un componente de Windows. **Uno por uno**, con ' +
      'comprobación y reversión entre cada uno. Ninguno entra en los presets.'
  },
  {
    risk: 'irreversible',
    title: 'Pasada 4 — irreversible',
    note:
      'El motor no registra entrada de recuperación porque no hay vuelta atrás: reinstalar exige el ' +
      'paquete original, que ya no está. **Sólo sobre una instantánea desechable**, y al final del todo.'
  }
]

/**
 * Un tweak puede llevar decenas de acciones del mismo tipo — `manualservicesfull`
 * toca 190 servicios. Listarlas una a una entierra el resto del documento, así que
 * por encima de `MAX_SAME_KIND` se muestran las primeras y se dice cuántas quedan.
 */
const MAX_SAME_KIND = 6

function collapse(actions: readonly TweakAction[]): { action: TweakAction; rest?: number }[] {
  const out: { action: TweakAction; rest?: number }[] = []
  let i = 0
  while (i < actions.length) {
    const kind = actions[i].kind
    let n = i
    while (n < actions.length && actions[n].kind === kind) n++
    const run = actions.slice(i, n)
    if (run.length > MAX_SAME_KIND) {
      for (const action of run.slice(0, MAX_SAME_KIND - 1)) out.push({ action })
      out.push({ action: run[MAX_SAME_KIND - 1], rest: run.length - MAX_SAME_KIND })
    } else {
      for (const action of run) out.push({ action })
    }
    i = n
  }
  return out
}

function tweakBlock(t: TweakDef): string {
  const flags = [
    `\`${t.group}\``,
    t.requiresAdmin ? 'admin' : 'sin admin',
    t.requiresReboot ? '**reinicio**' : null,
    t.exclusiveGroup ? `excluyente: \`${t.exclusiveGroup}\`` : null,
    t.excludeFromPresets ? 'fuera de presets' : null,
    t.minWindowsBuild ? `build ≥ ${t.minWindowsBuild}` : null
  ]
    .filter(Boolean)
    .join(' · ')

  const checks = collapse(t.actions)
    .map(({ action, rest }) => {
      const { cmd, expect } = check(action)
      const line = `  - \`${action.kind}\` → \`${cmd}\`\n    <br>esperado: ${expect}`
      return rest
        ? `${line}\n    <br>y ${rest} más del mismo tipo — la lista entera está en el catálogo`
        : line
    })
    .join('\n')

  return `- [ ] **\`${t.id}\`** — ${label(t)}\n  <br>${flags}\n${checks}`
}

export function render(): string {
  const t = ALL_TWEAKS as TweakDef[]
  const byRisk = (r: TweakRisk): TweakDef[] =>
    t
      .filter((x) => x.risk === r)
      .sort((a, b) => a.group.localeCompare(b.group) || a.id.localeCompare(b.id))

  const counts = RISKS.map((r) => `${byRisk(r.risk).length} ${r.risk}`).join(' · ')
  const reboot = t.filter((x) => x.requiresReboot)

  const out: string[] = []
  out.push(`# Prueba manual — fase 8

> **Generado.** No editar a mano: sale de \`scripts/phase8-checklist.ts\` a partir
> de \`src/shared/tweaks/catalog\`. Para regenerarlo:
>
> \`\`\`
> npx tsx scripts/phase8-checklist.ts
> \`\`\`

${t.length} tweaks en el catálogo del Optimizer (${counts}), más los 8 que
\`tools-mapping.ts\` deriva a páginas que ya existían. ${t.filter((x) => x.requiresAdmin).length}
necesitan elevación y ${reboot.length} sólo surten efecto tras reiniciar.

Ninguno se ha aplicado nunca a una máquina real: hasta ahora todo está verificado
por pruebas unitarias y por la vista previa de producto, que no toca el sistema.
Esta lista existe para que eso deje de ser cierto de forma ordenada.

## La máquina

- Windows 11, a ser posible la misma build que el equipo de destino
  (\`winver\`). Varios tweaks declaran \`minWindowsBuild\` y no se ofrecen por
  debajo de esa build, así que en una máquina vieja no los verás.
- **Máquina virtual con instantáneas**, o un equipo que puedas reinstalar. La
  pasada 4 no tiene vuelta atrás y la 3 toca seguridad.
- Cuenta de administrador. Sin ella el Optimizer se muestra en modo lectura
  (\`optimizer.notElevated\`) y 96 de los ${t.length} tweaks no se pueden aplicar.
- **Protección del sistema activada** en C:. \`restore-point.ts\` detecta que está
  desactivada de forma independiente del idioma y, si lo está, el motor aborta
  cualquier lote de riesgo medio o superior en vez de seguir sin red.
- Instantánea limpia *antes* de empezar, y otra entre pasadas.

## Llevarlo a la máquina

Desde este repositorio, en Windows:

\`\`\`
npm ci
npm run package:win
\`\`\`

Deja en \`dist/\` un \`REDRUM-Setup-1.0.0.exe\` y un \`REDRUM-Portable-1.0.0.exe\`.
Para la prueba conviene el portable: no escribe en Archivos de programa ni deja
desinstalador, así que la instantánea vuelve a un estado más limpio.

Si prefieres ejecutarlo desde el código, \`npm run dev\` en la propia máquina de
pruebas. Lo que **no** sirve para esta fase es \`npm run dev:ui\`: es la vista
previa con datos de muestra y no toca el sistema.

## Cómo anotar

Cada tweak lleva, además de su casilla, el comando que confirma el cambio y el
valor que se espera ver. El orden de cada pasada es: **leer → aplicar → confirmar
→ deshacer → confirmar que volvió**. Lo que importa anotar es dónde se rompe esa
cadena, no que el interruptor se ponga en verde:

1. **Leer.** Abre \`/optimizer\` y pulsa *Rescan*. El estado que muestra cada fila
   (\`applied\` / \`not-applied\` / \`partial\` / \`unknown\` / \`unreadable\`) tiene que
   coincidir con lo que diga el comando *antes* de tocar nada. Aquí es donde
   aparecen los \`read()\` mal escritos, y es la parte que ninguna prueba unitaria
   puede cubrir.
2. **Aplicar.** El cajón de aplicación debe decir qué va a hacer, pedir UAC una
   sola vez para todo el lote y crear el punto de restauración cuando toca.
3. **Confirmar** con el comando de la lista.
4. **Deshacer** desde la página de Recuperación.
5. **Confirmar que volvió** con el mismo comando. Un \`revert\` que deja el valor
   a 0 donde antes no existía ninguno *no* es volver atrás: es otro cambio.

Un tweak que falle anótalo con su id, lo que mostraba la app y lo que mostraba el
comando. Un fallo del motor no debería detener el resto del lote — eso también se
está probando.
`)

  for (const { risk, title, note } of RISKS) {
    const list = byRisk(risk)
    out.push(`\n## ${title}\n\n${note}\n\n${list.length} tweaks.\n`)
    out.push(list.map(tweakBlock).join('\n\n'))
    out.push('')
  }

  out.push(`\n## Después de las cuatro pasadas

### Reinicio

Estos ${reboot.length} sólo surten efecto al reiniciar, así que su comprobación
va después de un reinicio completo, no justo tras aplicarlos:

${reboot.map((x) => `- [ ] \`${x.id}\` — ${label(x)}`).join('\n')}

### Presets

- [ ] \`basic\` — aplicar sobre instantánea limpia, comprobar que la lista de
      *dropped* que muestra la UI coincide con lo que excluye \`resolvePreset\`.
- [ ] \`strict\` — ídem.
- [ ] \`extreme\` — ídem. En v1.0.1 este preset desinstalaba Store, OneDrive y
      Edge sin avisar; aquí esos 17 ids están fuera de los presets, así que lo
      que se comprueba es justamente que **no** los toque.

### App Installer

El plan se calcula sin tocar la máquina, así que lo que falta por probar es la
ejecución real:

- [ ] Instalar 2–3 apps por **winget** y comprobar que llegan.
- [ ] Instalar 1–2 por **Chocolatey**.
- [ ] Una app que no exista en el gestor elegido: la página debe decir de
      antemano que no se puede y por qué, sin lanzar nada.
- [ ] Actualización masiva (\`winget upgrade --all\`).

### Unattended Setup

- [ ] Generar \`autounattend.xml\` y validarlo contra el esquema.
- [ ] Comprobar que los 118 ajustes que se renderizan están, y que \`onedrive\` y
      \`aifiles\` se nombran como omitidos en vez de desaparecer sin más.
- [ ] Opcional, y es la prueba de verdad: instalar Windows con ese XML.

### Recuperación

- [ ] Deshacer todo lo reversible desde la página de Recuperación y confirmar que
      la máquina vuelve al estado de la instantánea inicial.
- [ ] Comprobar que los 6 irreversibles **no** aparecen como deshacibles.

## Cuando termine

Queda el changelog, que es la otra mitad de la fase 8. Y el aviso de siempre:
hay dos commits con \`BREAKING CHANGE\`, así que \`npm run release\` propondrá un
salto mayor.
`)

  return out.join('\n')
}

// Sólo escribe cuando se ejecuta el script; importarlo (desde su prueba) no
// toca el disco.
if (require.main === module) {
  writeFileSync(OUT, render(), 'utf8')
  console.log(`escrito ${OUT}`)
}
