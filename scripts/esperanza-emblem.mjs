// Genera public/brand/esperanza-ancla-mariquilla.svg desde lib/esperanza-emblem.js.
// Uso: node scripts/esperanza-emblem.mjs
import { writeFileSync } from 'node:fs'
import { esperanzaEmblemSvg } from '../lib/esperanza-emblem.js'

writeFileSync(new URL('../public/brand/esperanza-ancla-mariquilla.svg', import.meta.url), `${esperanzaEmblemSvg()}\n`)
