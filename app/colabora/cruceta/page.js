import { redirect } from 'next/navigation'

// «Envía la cruceta» vive ahora en el formulario único de Colabora, categoría
// «Cambios musicales y estrenos» (opción «Repertorio de una salida»). Se
// conserva la ruta para los enlaces de Crucetas musicales.
export default function SendRepertoirePage() {
  redirect('/colabora?categoria=musica#aportacion')
}
