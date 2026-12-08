function normalized(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

export function processionalRank(item = {}) {
  const value = normalized([
    item.tipo,
    item.type,
    item.nombre,
    item.name,
  ].filter(Boolean).join(' '))

  if (value.includes('misterio')) return 10
  if (/\b(jesus|senor|cristo|nazareno|crucificado|cautivo)\b/.test(value)) return 20
  if (/\b(virgen|palio|dolorosa|madre|maria)\b/.test(value)) return 30
  return 40
}

export function orderProcessionalItems(items = []) {
  return items
    .map((item, index) => ({ item, index }))
    .sort((first, second) => (
      processionalRank(first.item) - processionalRank(second.item)
      || first.index - second.index
    ))
    .map(({ item }) => item)
}

// El tipo del paso prevalece sobre palabras de su título (un palio puede
// mencionar al Cristo y un misterio incluir una Virgen). Orden de las
// andas, no de las imágenes que participan en ellas.
const VERIFIED_FIRST_STEPS = new Set([
  'paso-humildad-cerro-aguila',
  'paso-divina-misericordia-siete-palabras',
  'paso-cristo-coronacion-espinas-valle',
  'paso-misterio-sagrado-decreto-trinidad',
])

export function isOtherProcessionalStep(item = {}) {
  const type = normalized(item.tipo || item.type)
  return /\b(gloria|eucaristic[oa]|custodia)\b/.test(type)
    || item.slug === 'paso-piedad-san-jose-coria-del-rio'
}

export function stepProcessionalRank(item = {}) {
  const type = normalized(item.tipo || item.type)
  const name = normalized(item.nombre || item.name)
  const value = type + ' ' + name
  if (isOtherProcessionalStep(item)) return 100
  if (/entrada\b.*\bjerusalen|borriquita|triunfo de la santa cruz|\bcanina\b|sagrado decreto/.test(value)) return 1
  if (VERIFIED_FIRST_STEPS.has(item.slug)) return 2
  if (/\bpalio\b/.test(type) || /^(paso de )?palio\b/.test(name)) return 80
  if (/\bduelo\b/.test(value)) return 70
  if (/\burna\b|santo sepulcro|santo entierro|cristo yacente/.test(value)) return 55
  if (/\bsan juan\b/.test(name) && !/\b(misterio|cristo|jesus)\b/.test(name)) return 65
  if (/\bpiedad\b|quinta angustia/.test(value) && !/\bpalio\b/.test(type)) return 52
  if (/\bmisterio\b/.test(type) || /\bmisterio\b/.test(name)) return 20
  if (/\b(columna|azotes|cautivo|prendimiento|coronacion de espinas)\b/.test(value)) return 25
  if (/\bnazareno\b/.test(value)) return 30
  if (/\b(jesus|senor|cristo|crucificado)\b/.test(value)) return 40
  if (/\b(virgen|palio|dolorosa|madre|maria|senora)\b/.test(value)) return 80
  return 50
}

// Las precedencias verificadas ganan a las reglas de presentación. En caso
// de empate se conserva el orden de entrada, sin inventar puestos históricos.
export function orderBrotherhoodSteps(items = []) {
  return items.map((item, index) => ({ item, index })).sort((a, b) => {
    const ar = stepProcessionalRank(a.item)
    const br = stepProcessionalRank(b.item)
    return ar - br || a.index - b.index
  }).map(({ item }) => item)
}
