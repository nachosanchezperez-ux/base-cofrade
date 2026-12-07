// Cliente Supabase en memoria, SOLO LECTURA, para probar la ingestión
// estructurada sin red. Implementa lo que usan sus lecturas: select, eq, neq,
// in, is, or (forma «col.in.(…)» y «and(col.is.null,col.in.(…))»), order,
// range, limit, maybeSingle y single. Cualquier escritura lanza un error.

function matchesCondition(row, condition) {
  const [column, operator, ...rest] = condition.split('.')
  const raw = rest.join('.')
  if (operator === 'in') return raw.replace(/^\(|\)$/g, '').split(',').includes(String(row[column]))
  if (operator === 'is') return raw === 'null' ? row[column] == null : String(row[column]) === raw
  if (operator === 'eq') return String(row[column]) === raw
  throw new Error(`Operador no soportado en or(): ${operator}`)
}

function splitTopLevel(text) {
  const parts = []
  let depth = 0
  let current = ''
  for (const char of text) {
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (char === ',' && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += char
    }
  }
  if (current) parts.push(current)
  return parts
}

function matchesOr(row, expression) {
  return splitTopLevel(expression).some((part) => {
    const and = /^and\((.*)\)$/.exec(part)
    if (and) return splitTopLevel(and[1]).every((condition) => matchesCondition(row, condition))
    return matchesCondition(row, part)
  })
}

class Query {
  constructor(rows) {
    this.rows = rows
    this.filters = []
    this.columns = null
    this.from = 0
    this.to = Infinity
    this.mode = 'many'
  }
  select(columns) { this.columns = columns; return this }
  eq(column, value) { this.filters.push((row) => row[column] === value); return this }
  neq(column, value) { this.filters.push((row) => row[column] !== value); return this }
  in(column, values) { const set = new Set(values); this.filters.push((row) => set.has(row[column])); return this }
  is(column, value) { this.filters.push((row) => (value === null ? row[column] == null : row[column] === value)); return this }
  ilike(column, value) { const wanted = String(value).replace(/%/g, '').toLowerCase(); this.filters.push((row) => String(row[column] || '').toLowerCase().includes(wanted)); return this }
  or(expression) { this.filters.push((row) => matchesOr(row, expression)); return this }
  order() { return this }
  range(from, to) { this.from = from; this.to = to; return this }
  limit(count) { this.to = this.from + count - 1; return this }
  maybeSingle() { this.mode = 'maybe'; return this }
  single() { this.mode = 'single'; return this }
  insert() { throw new Error('El cliente de prueba es de solo lectura.') }
  update() { throw new Error('El cliente de prueba es de solo lectura.') }
  upsert() { throw new Error('El cliente de prueba es de solo lectura.') }
  delete() { throw new Error('El cliente de prueba es de solo lectura.') }
  then(resolve, reject) {
    try {
      const pick = (row) => {
        if (!this.columns || this.columns.trim() === '*') return { ...row }
        const out = {}
        for (const column of this.columns.split(',').map((item) => item.trim()).filter(Boolean)) out[column] = row[column] ?? null
        return out
      }
      const data = this.rows.filter((row) => this.filters.every((filter) => filter(row))).slice(this.from, this.to + 1).map(pick)
      if (this.mode === 'many') return Promise.resolve({ data, error: null }).then(resolve, reject)
      if (this.mode === 'single' && data.length !== 1) return Promise.resolve({ data: null, error: { message: 'No es una sola fila' } }).then(resolve, reject)
      return Promise.resolve({ data: data[0] || null, error: null }).then(resolve, reject)
    } catch (error) {
      return Promise.reject(error).then(resolve, reject)
    }
  }
}

export function createFakeSupabase(tables = {}) {
  const calls = []
  return {
    calls,
    from(table) {
      calls.push(table)
      return new Query(tables[table] || [])
    },
  }
}
