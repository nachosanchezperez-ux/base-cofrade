import EntityWorkspaceNav from '@/components/panel/EntityWorkspaceNav'

export default function DataWorkspaceLayout({ children }) {
  const items = [
    { label: 'Resumen', href: '/panel/datos', match: 'exact', mark: '01' },
    { label: 'Semáforo', href: '/panel/datos/semaforo', mark: '01b' },
    { label: 'Salud', href: '/panel/datos/salud', mark: '02' },
    { label: 'Referencias', href: '/panel/datos/referencias', mark: '03' },
    { label: 'Importar', href: '/panel/datos/importar', mark: '04' },
    { label: 'Advocaciones', href: '/panel/datos/advocaciones', mark: '05' },
    { label: 'Municipios', href: '/panel/datos/municipios', mark: '06' },
    { label: 'Lugares', href: '/panel/datos/lugares', match: 'exact', mark: '07' },
    { label: 'Horarios de templos', href: '/panel/datos/lugares/horarios', activePath: '/panel/datos/lugares', mark: '07b' },
    { label: 'Fotos y cuadrillas', href: '/panel/datos/fotos-y-cuadrillas', mark: '08' },
    { label: 'Ingesta estructurada', href: '/panel/datos/ingestion/estructurada', mark: '09' },
  ]

  return (
    <>
      <EntityWorkspaceNav
        eyebrow="Datos y calidad"
        description="Datos maestros, importaciones, referencias pendientes y diagnóstico editorial del grafo."
        items={items}
      />
      {children}
    </>
  )
}
