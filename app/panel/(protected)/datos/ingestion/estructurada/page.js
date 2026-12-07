import Link from 'next/link'
import { requirePanelUser } from '@/lib/panel/auth'
import { createClient } from '@/lib/supabase/server'
import { ASSISTANT_TEMPLATE, INGEST_CONTRACT_ID, STRUCTURED_MODEL_NAME } from '@/lib/ingest/structured/contract'
import StructuredStart from './StructuredStart'
import panelStyles from '@/app/panel/panel.module.css'

export const metadata = { title: 'Ingestión estructurada · Panel' }

export default async function StructuredIngestionPage() {
  const user = await requirePanelUser()
  const supabase = await createClient()
  const canEdit = ['admin', 'editor'].includes(user.role)
  const result = await supabase
    .from('document_imports')
    .select('id, source_title, source_url, status, application_summary, created_at')
    .eq('model_name', STRUCTURED_MODEL_NAME)
    .order('created_at', { ascending: false })
    .limit(20)
  if (result.error) throw new Error(`No se pudo cargar el historial: ${result.error.message}`)

  return <div className={panelStyles.pageWrap}>
    <header className={panelStyles.pageHeader}>
      <div>
        <span className={panelStyles.eyebrow}>ChatGPT · Claude · Work → revisión → lote gobernado</span>
        <h1>Ingestión estructurada</h1>
        <p>Pega lo que te devuelve un asistente (o escríbelo a mano) con el contrato {INGEST_CONTRACT_ID}. Hilo Cofrade no llama a ninguna IA: solo lee el texto, lo cruza con la base y prepara un lote en borrador para que lo apruebes.</p>
      </div>
      <Link className={panelStyles.rowLink} href="/panel/datos/ingestion">← Ingestión asistida</Link>
    </header>
    <StructuredStart canEdit={canEdit} template={ASSISTANT_TEMPLATE} recent={result.data || []} />
  </div>
}
