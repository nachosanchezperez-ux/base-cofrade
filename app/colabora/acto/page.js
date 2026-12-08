import { redirect } from 'next/navigation'

// «Envía tu acto» vive ahora en el formulario único de Colabora, categoría
// «Cultos y procesiones». Se conserva la ruta: la Agenda y enlaces ya
// compartidos siguen funcionando.
export default function SendActPage() {
  redirect('/colabora?categoria=cultos#aportacion')
}
