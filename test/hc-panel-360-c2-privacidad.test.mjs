import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { attachmentShouldGo, contributionNeedsAnonymizing, cronAuthorized, purgeCutoffs, purgeEnabled } from '../lib/contributions/purge.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const NOW = new Date('2027-06-01T03:37:00Z')
const days = (n) => new Date(NOW.getTime() - n * 86_400_000).toISOString()

test('C2 · solo se anonimiza el contacto de lo caducado y que aún tiene contacto', () => {
  assert.equal(contributionNeedsAnonymizing({ expires_at: days(1), contact_email: 'a@b.es' }, NOW), true)
  assert.equal(contributionNeedsAnonymizing({ expires_at: days(1), client_fingerprint_hash: 'x' }, NOW), true)
  assert.equal(contributionNeedsAnonymizing({ expires_at: days(-1), contact_email: 'a@b.es' }, NOW), false)
  assert.equal(contributionNeedsAnonymizing({ expires_at: days(1) }, NOW), false)
  assert.equal(contributionNeedsAnonymizing({ contact_email: 'a@b.es' }, NOW), false)
})

test('C2 · archivos: rechazadas a los 30 días, caducadas siempre, aceptadas y pendientes se quedan', () => {
  const file = { id: 'f', storage_path: 'x/y.jpg', deleted_at: null }
  assert.equal(attachmentShouldGo(file, { status: 'rejected', reviewed_at: days(31), expires_at: days(-300) }, NOW), true)
  assert.equal(attachmentShouldGo(file, { status: 'rejected', reviewed_at: days(29), expires_at: days(-300) }, NOW), false)
  assert.equal(attachmentShouldGo(file, { status: 'accepted', reviewed_at: days(200), expires_at: days(-100) }, NOW), false)
  assert.equal(attachmentShouldGo(file, { status: 'pending', expires_at: days(1) }, NOW), true)
  assert.equal(attachmentShouldGo({ ...file, deleted_at: days(2) }, { status: 'rejected', reviewed_at: days(90) }, NOW), false)
  assert.equal(attachmentShouldGo(file, { status: 'rejected' }, NOW), false)
  assert.equal(purgeCutoffs(NOW).rejectedBefore, days(30))
})

test('C2 · la ruta exige el secreto de Vercel Cron, admite simulación y se puede detener', () => {
  assert.equal(cronAuthorized('Bearer 0123456789abcdef0123', '0123456789abcdef0123'), true)
  assert.equal(cronAuthorized('Bearer otra', '0123456789abcdef0123'), false)
  assert.equal(cronAuthorized(null, '0123456789abcdef0123'), false)
  assert.equal(cronAuthorized('Bearer ', ''), false)
  assert.equal(cronAuthorized('Bearer corto', 'corto'), false)
  assert.equal(purgeEnabled({}), true)
  assert.equal(purgeEnabled({ COLABORA_PURGE_ENABLED: 'false' }), false)
  const route = read('app/api/cron/colabora-purge/route.js')
  assert.match(route, /cronAuthorized\(request\.headers\.get\('authorization'\), process\.env\.CRON_SECRET\)/)
  assert.match(route, /searchParams\.get\('dry'\) === '1'/)
  assert.match(route, /if \(!dryRun\)/)
  assert.match(route, /object_type: 'automation_run'/)
  const vercel = JSON.parse(read('vercel.json'))
  assert.deepEqual(vercel.crons, [{ path: '/api/cron/colabora-purge', schedule: '37 3 * * *' }])
})

test('C2 · el correo y la huella dejan de ser legibles por API; solo la administración ve el correo', () => {
  const sql = read('supabase/migrations/20261216100000_contributions_privacy_hardening.sql')
  const grantSelect = sql.match(/grant select \(([\s\S]*?)\) on public\.contributions/)[1]
  const grantUpdate = sql.match(/grant update \(([\s\S]*?)\) on public\.contributions/)[1]
  for (const column of ['contact_email', 'client_fingerprint_hash']) {
    assert.doesNotMatch(grantSelect, new RegExp(`\\b${column}\\b`))
  }
  for (const column of ['contact_email', 'contact_name', 'client_fingerprint_hash', 'consented_at', 'privacy_version', 'submission_hash']) {
    assert.doesNotMatch(grantUpdate, new RegExp(`\\b${column}\\b`))
  }
  assert.match(sql, /current_panel_role\(\)\) = 'admin'/)
  assert.match(sql, /revoke all on function public\.panel_contribution_contact_email\(uuid\) from public, anon/)
  assert.doesNotMatch(sql, /\b(delete from|truncate|drop table|drop column)\b/i)

  // El Panel ya no pide la columna y solo la administración llama a la función.
  const loader = read('lib/panel/contributions.js')
  assert.doesNotMatch(loader, /contact_email,/)
  assert.match(loader, /role === 'admin'/)
  const page = read('app/panel/(protected)/aportaciones/page.js')
  assert.match(page, /user\.role === 'admin' \? \(focused\.contact_email/)
  assert.match(page, /role: user\.role/)
})

test('C2 · las columnas que lee o modifica el Panel siguen permitidas', () => {
  const sql = read('supabase/migrations/20261216100000_contributions_privacy_hardening.sql')
  const grantSelect = sql.match(/grant select \(([\s\S]*?)\) on public\.contributions/)[1].split(/[\s,]+/).filter(Boolean)
  const grantUpdate = sql.match(/grant update \(([\s\S]*?)\) on public\.contributions/)[1].split(/[\s,]+/).filter(Boolean)
  const loader = read('lib/panel/contributions.js')
  const selected = [...loader.matchAll(/const (?:LIST_BASE|DETAIL_BASE|CATEGORY_COLUMNS) = [`']([\s\S]*?)[`']/g)]
    .flatMap((match) => match[1].replace(/\w+\([^)]*\)/g, '').split(/[\s,]+/)).filter((name) => /^[a-z_]+$/.test(name))
  for (const column of selected) assert.ok(grantSelect.includes(column), `falta SELECT de ${column}`)
  for (const file of ['app/panel/(protected)/aportaciones/actions.js', 'lib/panel/contribution-links.js', 'lib/panel/quick-act.js']) {
    const source = read(file)
    for (const match of source.matchAll(/from\('contributions'\)\.select\('([^']+)'\)/g)) {
      for (const column of match[1].split(/[\s,]+/)) assert.ok(grantSelect.includes(column), `${file}: falta SELECT de ${column}`)
    }
  }
  const actions = read('app/panel/(protected)/aportaciones/actions.js') + read('lib/panel/contribution-links.js')
  for (const column of ['status', 'resolution_summary', 'reviewed_by', 'reviewed_at', 'resolved_at', 'title', 'description', 'entity_id', 'contribution_type', 'category', 'payload', 'linked_object_type', 'linked_object_id']) {
    assert.ok(grantUpdate.includes(column), `falta UPDATE de ${column}`)
  }
  assert.ok(actions.length > 0)
})
