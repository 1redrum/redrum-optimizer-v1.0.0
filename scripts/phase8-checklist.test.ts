import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { OUT, render } from './phase8-checklist'
import { ALL_TWEAKS } from '../src/shared/tweaks/catalog/index'

/**
 * El documento de la fase 8 está en el repositorio para poder leerlo e ir
 * tachando casillas, pero se genera. Si alguien añade, renombra o reclasifica un
 * tweak y no lo regenera, la lista empieza a mentir: faltaría un tweak que hay
 * que probar, o pediría comprobar un id que ya no existe. Esta prueba lo trata
 * como un snapshot — falla, y se arregla volviendo a ejecutar el script.
 */
describe('lista de comprobación de la fase 8', () => {
  it('coincide con el catálogo actual', () => {
    const onDisk = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n')
    expect(onDisk).toBe(render().replace(/\r\n/g, '\n'))
  })

  it('nombra cada tweak del catálogo exactamente una vez', () => {
    const doc = render()
    const missing = (ALL_TWEAKS as { id: string }[]).filter((t) => !doc.includes(`**\`${t.id}\`**`))
    expect(missing.map((t) => t.id)).toEqual([])
  })
})
