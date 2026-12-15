# HC-PANEL-COMUNIDAD-360-01 · Fase A: auditoría y propuesta (15/12/2026)

Punto de partida: main `146e191` (#1579), producción READY con ese commit.
Auditoría de solo lectura: código, PR, ramas y consultas SELECT a Supabase.
Sin Apply, sin migraciones, sin escrituras y sin fusiones. Coste: 0 €.

## 0. Lo que conviene saber primero

1. **HC-AUTOMATION-01 no existe** en el repositorio, en las ramas, en las PR ni en
   los documentos del Project. Las automatizaciones reales son las de la serie
   HC-AUTO / HC-INGEST / HC-MEDIA / HC-PUBLISH y los flujos de GitHub Actions
   (§4). Si HC-AUTOMATION-01 es un encargo preparado en ChatGPT, hace falta su
   texto para coordinarlo.
2. **Colabora está cerrada en producción** (comprobado hoy en /colabora: «Las
   aportaciones públicas aún no están abiertas»). En la base: 0 aportaciones y
   0 intentos de envío.
3. **El nuevo Colabora ya está hecho a medias**: la PR #1501 (formulario único
   de 7 categorías, accesos desde fichas y bandeja de aportaciones) sigue en
   borrador desde el 07/12, 98 commits por detrás de main y con 49 archivos.
   Su esquema (#1500) **sí está aplicado** en producción. La Fase C debe
   partir de #1501, no de cero.
4. **El Panel tiene un solo usuario** (administrador). Los permisos de editor y
   colaborador existen, pero nadie los usa todavía.
5. **La edición desde la web ya es el canal principal**: en los últimos 30 días,
   126 de los 203 cambios auditados (sin contar la Bandeja) llegaron con el
   lápiz desde las fichas públicas, y solo 77 desde el Panel.

## 1. Mapa del Panel actual

98 pantallas bajo `/panel`, agrupadas en el menú (`lib/panel/navigation.js`):

| Grupo | Módulos |
|---|---|
| Inicio | Resumen · Bandeja editorial · Nuevo acto · Actos extraordinarios · Hoy (con Banco, Destacados y Programación) |
| Contenido | Hermandades (12 secciones: portada, titulares, pasos, salidas y recurrentes, cultos, hábito, jornada, historia, patrimonio, canales, multimedia) · Glorias · Imágenes (autorías, intervenciones, portada) · Pasos (música, patrimonio, responsables) · Bandas (9 secciones) · Marchas (autoría, dedicatorias, grabaciones) · Conciertos · Extraordinarias (general, horarios, música, fuentes) · Igualás y ensayos · Acontecimientos · Noticias |
| Documentación | Personas · Fuentes · Multimedia · Relaciones · Legal · Aportaciones |
| Sistema | Datos (salud, frescura, profundidad, referencias, municipios, lugares y horarios de templos, advocaciones, fotos y cuadrillas, Importar, Ingesta asistida y estructurada) · Equipo (solo administración) |

Herramientas transversales que ya existen y se reutilizan:

- **Paleta ⌘K** (`PanelCommandPalette`): buscar, recientes y «Nuevo». En móvil,
  la barra inferior abre los mismos modos.
- **Bandeja editorial** (`/panel/editorial`): propuestas de lotes del importador
  con antes/ahora, aprobar, editar, rechazar, aplazar y deshacer; historial en
  `audit_log`.
- **Importador gobernado** (`bulk_imports`): 15 lotes en `ready`, 86 completados.
- **Ingesta asistida** (`document_imports`): 8 documentos en revisión, el último
  del 21/09 (cola parada).
- **Lápiz en la web** (`lib/panel/front-auth.js`): escudo, portada, hábito, foto y
  datos de la Cruz de Guía, portada del cortejo, foto de salida, foto y edición
  rápida de igualás.

## 2. Diagnóstico priorizado

| Prioridad | Hallazgo | Propuesta |
|---|---|---|
| **P1** | La paleta ⌘K tenía su propia lista de módulos y había quedado atrás: le faltaban 9 (Bandeja, Nuevo acto, Actos extraordinarios, Glorias, Conciertos, Noticias, Aportaciones, Legal, Equipo). «Nuevo» solo ofrecía 4 altas de 11. | **Resuelto en la PR B1** (§7). |
| **P1** | Las ediciones desde el Panel no guardan el valor anterior (0 de 77 en 30 días). Solo el lápiz de hábito, escudo, foto de salida y la edición rápida de igualás guardan `previous`/`before`. Sin eso no hay comparación ni restauración. | B3: un ayudante común `auditChange({ before, after })` en las acciones de guardado, empezando por las más usadas. Sin tablas nuevas: `audit_log.changed_fields`. |
| **P1** | Colabora cerrada; #1501 envejece en borrador. | Fase C sobre #1501 (§5). |
| **P2** | El buscador global solo encuentra 6 tipos de ficha, extraordinarias e igualás. No encuentra noticias, conciertos, acontecimientos, cultos, lugares ni fuentes. | B2: ampliar `/api/panel/search` con los mismos límites y sesión. |
| **P2** | Los resultados del certificador editorial diario solo quedan en GitHub Actions (lee con clave pública y no escribe). El Panel no los ve. | Fase E (§4). |
| **P2** | Ingesta asistida con 8 documentos parados desde septiembre. | Revisar o archivar desde el Panel; decisión editorial. |
| **P3** | El Resumen enseña cifras de archivo (publicado, borradores) más que tareas. | B2: Resumen operativo con «qué hay que hacer hoy» (§3). |

## 3. Propuesta de navegación (incremental)

No se cambia el menú ni las URL. Se añade una capa de trabajo encima:

1. **Resumen operativo** (`/panel`), en este orden en móvil:
   - Bandeja editorial: pendientes (ya existe).
   - Aportaciones nuevas (cuando se abra Colabora).
   - Agenda de los próximos 15 días sin foto o cartel (ya existe).
   - Avisos P0/P1 del certificador (Fase E).
   - Lotes `ready` sin aplicar y automatizaciones con fallo (Fase E).
   - Actividad reciente (ya existe).
2. **Una sola búsqueda global** (⌘K / botón Buscar) que encuentre cualquier
   cosa editable y lleve a su sección exacta.
3. **«Nuevo» completo**: todas las altas en un toque (hecho en B1).
4. **Filtros persistentes** en listados largos (Hermandades, Igualás,
   Extraordinarias), guardados en la URL y en el navegador, como ya hacen los
   recientes de la paleta.
5. **Edición contextual**: el lápiz de la web sigue siendo la vía rápida; el
   Panel queda para la edición completa.

### Prototipo móvil · Resumen operativo (375 px)

```
┌──────────────────────────────┐
│ Hola, Nacho                  │
│ ┌──────────────────────────┐ │
│ │ 34  Bandeja editorial  → │ │
│ │     2 lotes sin aplicar  │ │
│ └──────────────────────────┘ │
│ ┌────────────┐┌────────────┐ │
│ │ 3 Aporta-  ││ 2 Avisos   │ │
│ │  ciones  → ││  P1      → │ │
│ └────────────┘└────────────┘ │
│ Agenda · 15 días             │
│ 7 actos sin foto ni cartel   │
│  jue 17 · Besamanos…  Subir →│
│  …                           │
│ Automatizaciones             │
│  ✓ Certificador · 06:23      │
│  ✕ Ingesta · fuente caída  → │
├──────────────────────────────┤
│ ⌂ Inicio ⌕ Buscar ↺ ＋ ☰ Menú│
└──────────────────────────────┘
```

### Prototipo móvil · Buscar (⌘K)

```
┌──────────────────────────────┐
│ ⌕ macarena              Esc  │
│ [Buscar] [Recientes] [Nuevo] │
│ MÓDULOS Y RESULTADOS         │
│ H  Hermandad de la Macarena →│
│ I  Esperanza Macarena      → │
│ P  Paso de palio           → │
│ N  Noticia · Rosario…  (B2)  │
│ ♪  Concierto · …       (B2)  │
└──────────────────────────────┘
```

## 4. Centro de automatizaciones (Fase E)

Lo que existe hoy y que el centro debe **leer**, sin crear un sistema paralelo:

| Automatización | Dónde corre | Dónde deja el resultado |
|---|---|---|
| Certificador editorial (HC-AUTO-CORE-01A) | Actions, diario 05:23 UTC | Solo en Actions |
| Integridad de datos | Actions | Solo en Actions |
| Piloto de ingesta estructurada y de publicación | Actions | Actions + `bulk_imports` |
| Ingesta estructurada y asistida (HC-INGEST-01A) | Panel | `document_imports`, `bulk_imports` |
| Fotos y cuadrillas (HC-MEDIA-AUTO-01) | Panel | `bulk_imports`, `audit_log` |
| Propagación al publicar (HC-PUBLISH-AUTO-01) | Panel | revalidación |
| Smoke SEO de producción, IndexNow, QA | Actions | Solo en Actions |
| Servidor Linux del propietario | Fuera del repositorio | Desconocido |

Propuesta: una vista `/panel/datos/automatizaciones` que reúna lotes
(`bulk_imports`: estado, origen, errores, duplicados, conflictos), documentos
(`document_imports`) e historial (`audit_log`). Para lo que hoy solo vive en
Actions hay dos caminos a 0 €, **pendientes de decisión**:

- **a)** que el flujo guarde un resumen en la base (necesita la clave secreta
  en Actions, que se descartó el 07/12 porque el repositorio es público);
- **b)** que el Panel lea la API de Actions con un token de solo lectura en
  Vercel (sin tocar la base).

Recomiendo **b**. «Consumo de recursos» y «fuentes inaccesibles» solo pueden
mostrarse si las automatizaciones lo registran; hoy no lo hacen.

## 5. Diagnóstico de Colabora y propuesta (Fase C)

**Estado:**

- Producción: cerrada a propósito. Faltan las claves de Turnstile (las crea
  el propietario en Cloudflare, sin coste).
- main: Colabora fase 1 (formulario general de 4 tipos, más `/colabora/acto`
  y `/colabora/cruceta`). Ya tiene cuarentena privada, Turnstile, campo trampa,
  límites de envío, recodificación de fotos sin metadatos y consentimiento con
  versión.
- #1501 (borrador): formulario único por categorías, buscador de fichas,
  accesos «Aporta información» desde fichas y bandeja `/panel/aportaciones`
  que precarga el alta de la Agenda o de la igualá. Nada se publica solo.
- Huecos abiertos desde el 07/12: purga de caducados y adjuntos rechazados
  (borra datos: necesita autorización) y correo del colaborador legible por API
  para cualquier miembro del Panel (cambia permisos: necesita autorización).
- Sin analítica: Colabora no envía ningún evento.

**Lo que pide el encargo y cómo encaja sin tablas nuevas:**

| Pide | Cómo |
|---|---|
| Perfil de quien aporta (Hermandad, banda, particular, fotógrafo) | Un paso previo «¿Quién eres?» guardado en `payload.contributor_profile`. Sin migración. |
| Correcciones, convocatorias y cultos, fotografías | Ya son categorías de #1501. |
| Nuevas entidades | `contribution_type = new_record` (ya existe) + categoría `correccion`/`sugerencia`. |
| Comunicaciones oficiales | Necesita una categoría nueva: cambio **aditivo** del CHECK de `category`. Requiere autorización. |
| Circuito trazable | `contributions` → bandeja `/panel/aportaciones` → alta precargada → `linked_object_id` + `audit_log`. No se duplica la Bandeja editorial: Aportaciones es la cola de entrada; la Bandeja editorial, la de lotes. El Resumen muestra las dos. |
| Derechos de fotos | Ya hay `rights_confirmed`, `photo_credit` y `photo_alt_text`. |

### Prototipo móvil · Colabora

```
┌──────────────────────────────┐
│ Colabora con Hilo Cofrade    │
│ ¿Quién eres?                 │
│ (•) Hermandad o agrupación   │
│ ( ) Banda                    │
│ ( ) Cofrade                  │
│ ( ) Fotógrafo o documentalista│
│ ¿Qué quieres enviarnos?      │
│ [Igualá] [Culto] [Música]    │
│ [Foto] [Corrección] [Otra]   │
│ Ficha: Hermandad de … ✓      │
│ (llega rellena desde la ficha)│
│ …campos del tipo elegido…    │
│ Fuente o enlace              │
│ Adjuntos (máx. 4 MB)         │
│ [ Enviar a revisión ]        │
└──────────────────────────────┘
```

## 6. Inventario de campos editables

Fuente: acciones de guardado del código y `audit_log` (30 días).

| Dato público | Panel | Lápiz en la web | Guarda el valor anterior |
|---|---|---|---|
| Escudo de la Hermandad | Sí | Sí (ficha y directorio) | Sí |
| Portada de la Hermandad | Sí | Sí | No |
| Hábito / túnica | Sí | Sí | Sí |
| Cruz de Guía: foto, datos y crédito | Sí | Sí | No |
| Portada y crédito del cortejo | Sí | Sí | No |
| Foto de salida / rosario (portada) | Sí | Sí | Sí |
| Igualá: foto, fecha, hora, lugar, capataces | Sí | Sí (edición rápida) | Sí |
| Datos generales de Hermandad, banda, imagen, paso y marcha | Sí | No | No |
| Salidas: horarios, recorrido, música | Sí | No | No |
| Cultos | Sí | No | No |
| Horario del templo | Sí | No | No |
| Noticias | Sí | No | No |
| Canales y redes de entidades | Sí | No | No |

**Siguiente paso del inventario (B2):** recorrer con sesión cada ficha pública y
marcar los campos visibles sin editor. No lo he podido hacer: requiere iniciar
sesión en el Panel.

## 7. Primera PR · B1: buscador y «Nuevo» completos

- La paleta lee los módulos de `lib/panel/navigation.js` (fuente única). Ya
  aparecen los 9 que faltaban; Equipo, solo para administración.
- También busca por la descripción del módulo: «cartel», «cultos» o
  «privacidad» llevan a su sitio.
- «Nuevo» pasa de 4 a 11 altas: acto de Agenda, igualá, extraordinaria,
  concierto, noticia, hermandad, imagen, paso, marcha, persona y acontecimiento.
  Las que viven al pie de su listado se abren con el ancla `#crear`.
- Sin consultas, tablas ni dependencias nuevas.

## 8. Hoja de ruta

| Fase | PR | Contenido | Criterio de aceptación | Necesita |
|---|---|---|---|---|
| B | **B1** | Buscador y «Nuevo» (esta PR) | ⌘K muestra los mismos módulos que el menú para cada perfil; las 11 altas abren su formulario; pruebas y build en verde | Revisión |
| B | B2 | Buscador con noticias, conciertos, acontecimientos, cultos y lugares; Resumen operativo | Cualquier registro editable se encuentra en ≤ 2 toques desde móvil; respuesta < 1 s; sin consultas N+1 | Revisión |
| B | B3 | Historial con antes/después en todas las acciones de guardado y botón «Restaurar» en la sección | Cada cambio guarda `before`/`after`; restaurar crea un cambio nuevo auditado; se comprueba `updated_at` para no pisar ediciones | Revisión |
| B | B4 | Filtros persistentes en Hermandades, Igualás y Extraordinarias | Al volver a un listado conserva filtros; la URL es compartible | Revisión |
| C | C1 | Rebase de #1501 sobre main + perfil «¿Quién eres?» + analítica sin datos personales | Pruebas de #1501 en verde; ningún texto libre, archivo ni correo en GA4 | Revisión |
| C | C2 | Cierre de huecos: purga de caducados y correo solo para administración | Purga probada en transacción deshecha | **Autorización** (borra datos y cambia permisos) |
| C | C3 | Apertura | Claves de Turnstile en Vercel; 4 envíos de prueba recorren el circuito y se rechazan | **El propietario crea las claves** |
| D | D1 | Componente «Sugerir una corrección / Aportar foto / Comunicar novedad / Notificar convocatoria» en fichas | Llega con ficha y apartado preseleccionados; se mide el origen | Revisión |
| E | E1 | `/panel/datos/automatizaciones` con lotes, documentos e historial | Solo lecturas; mismos datos que Importar e Ingesta | Revisión |
| E | E2 | Resultados de Actions en el Panel | Último resultado del certificador visible en el Resumen | **Decisión a/b** y token de solo lectura |

### Analítica (C1 y D1)

Eventos propuestos, solo con consentimiento y sin texto libre ni datos personales:
`colabora_open` (origen), `colabora_start` (categoría, perfil), `colabora_submit`
(categoría, perfil, con adjuntos sí/no), `colabora_abandon` (último paso),
`colabora_context_open` (tipo de ficha y apartado). El tiempo editorial se mide
en la base: de `created_at` a `reviewed_at` / `resolved_at`, ya existentes.

## 9. Decisiones que necesito

1. Texto o alcance de **HC-AUTOMATION-01**, o confirmar que se refiere a la serie HC-AUTO existente.
2. **Colabora:** ¿seguimos sobre #1501? (recomendado).
3. **Comunicaciones oficiales** como categoría nueva (migración aditiva).
4. **Fase E:** camino a o b para los resultados de Actions.
5. Crear las **claves de Turnstile** cuando quieras abrir Colabora.
