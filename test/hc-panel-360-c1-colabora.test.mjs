import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { CATEGORY_KEYS, CONTRIBUTOR_PROFILE_KEYS, composeCategoryContribution, contributionPayload } from '../lib/contributions/categories.js'
import { contributionFieldRows } from '../lib/contributions/review.js'
import { colaboraOrigin, colaboraStep } from '../lib/contributions/analytics.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const form = (values) => (name) => values[name] ?? ''
const SOL = '22222222-2222-4222-8222-222222222222'
const notice = {
  category: 'comunicado', entity_id: SOL, entity_kind: 'band', entity_name: 'Banda del Sol',
  notice_kind: 'Nombramiento', details: 'Nuevo director musical desde enero.', contributor_profile: 'banda',
}

test('C1 · «Comunicaciones oficiales» de Hermandad o banda, con perfil de quien aporta', () => {
  const composed = composeCategoryContribution(form(notice))
  assert.equal(composed.category, 'comunicado')
  assert.equal(composed.contributionType, 'new_record')
  assert.equal(composed.title, 'Nombramiento · Banda del Sol')
  assert.match(composed.description, /Quien aporta: Banda o formación musical/)
  const payload = contributionPayload(composed)
  assert.equal(payload.profile, 'banda')
  assert.deepEqual(contributionFieldRows({ category: 'comunicado', payload }).slice(0, 2), [['Quien aporta', 'Banda o formación musical'], ['Hermandad o banda', 'Banda del Sol']])
})

test('C1 · el perfil es opcional y solo admite valores de la lista', () => {
  const { contributor_profile: _omit, ...withoutProfile } = notice
  assert.equal(contributionPayload(composeCategoryContribution(form(withoutProfile))).profile, null)
  assert.match(composeCategoryContribution(form({ ...notice, contributor_profile: 'admin' })).error, /Quién eres/)
  assert.deepEqual(CONTRIBUTOR_PROFILE_KEYS, ['hermandad', 'banda', 'cofrade', 'fotografo'])
  assert.match(composeCategoryContribution(form({ ...notice, notice_kind: '' })).error, /tipo de comunicación/)
})

test('C1 · la migración admite exactamente las categorías del formulario y es aditiva', () => {
  const sql = read('supabase/migrations/20261216090000_contributions_category_comunicado.sql')
  const allowed = [...sql.match(/category IN \(([\s\S]*?)\)/)[1].matchAll(/'([a-z]+)'/g)].map((match) => match[1])
  assert.deepEqual([...allowed].sort(), [...CATEGORY_KEYS].sort())
  assert.doesNotMatch(sql, /\b(DELETE|UPDATE|DROP TABLE|DROP COLUMN|TRUNCATE)\b/i)
})

test('C1 · analítica sin datos personales: solo valores cerrados', () => {
  assert.equal(colaboraOrigin(null), 'directo')
  assert.equal(colaboraOrigin({ category: 'igualas' }), 'acceso')
  assert.equal(colaboraOrigin({ path: '/hermandades/el-baratillo', category: 'correccion' }), 'ficha_hermandades')
  assert.equal(colaboraStep('entity_text'), 'ficha')
  assert.equal(colaboraStep('attachments'), 'fuentes')
  assert.equal(colaboraStep('contact_email'), 'contacto')
  assert.equal(colaboraStep('details'), 'campos')
  assert.equal(colaboraStep('website'), '')
  const formSource = read('app/colabora/ContributionForm.js')
  const calls = [...formSource.matchAll(/trackEvent\('([a-z_]+)', \{([^}]*)\}/g)]
  assert.deepEqual(calls.map((call) => call[1]).sort(), ['colabora_abandon', 'colabora_open', 'colabora_start', 'colabora_submit'])
  for (const [, , params] of calls) {
    assert.doesNotMatch(params, /contact|email|name|details|description|title|sources|entity/i, params)
  }
})

test('C1 · sin la migración aplicada, «comunicado» se guarda igual con la categoría en el payload', () => {
  const actions = read('app/colabora/actions.js')
  assert.match(actions, /function categoryNotAllowed/)
  assert.match(actions, /contributions_category_check/)
  assert.match(actions, /category: null, payload: categoryColumns\.payload/)
  const review = read('lib/contributions/review.js')
  assert.match(review, /category: contribution\?\.category \|\| payload\.category/)
})
