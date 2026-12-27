import { Suspense } from 'react'
import HiloMovementsSection from '@/components/HiloMovementsSection'
import ProgrammeReturn from '@/components/ProgrammeReturn'

export const dynamic = 'force-static'

// El archivo musical por pasos ya no se monta aquí: va dentro de la sección
// «Acompañamientos» de la página (page.js), que se hidrata con ella. Desde el
// layout se colaba en esa sección antes de tiempo y daba el error #418.
export default async function BrotherhoodDetailLayout({ children, params }) {
  const { slug } = await params

  return (
    <>
      {children}
      <Suspense fallback={null}><HiloMovementsSection entityHref={`/hermandades/${slug}`} /></Suspense>
      <ProgrammeReturn />
    </>
  )
}
