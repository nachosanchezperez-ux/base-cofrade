# HC-AUTOMATION-01 · Inventario de automatizaciones y piloto del vigía de fuentes (15/12/2026)

**Precheck (23:30):** main en `a5f19fe` (#1586), con el despliegue de producción terminado; Supabase ACTIVE_HEALTHY. El encargo partía de `5fb5c95`; desde entonces se han fusionado #1579 a #1586.

Todo el trabajo ha sido de lectura. No se ha hecho Apply, no hay migraciones, no se ha escrito en la base, no se ha programado ningún cron y no se ha fusionado nada. Coste: 0 €; el piloto usa GitHub Actions, gratuito en un repositorio público.

## 1. Inventario real

| Proceso | Dónde | Programado | Estado real | Última ejecución | Clasificación |
|---|---|---|---|---|---|
| Certificador editorial (HC-AUTO-CORE-01A) | GitHub Actions | Diario, 05:23 UTC | Arranca con 14–17 h de retraso: entre las 19 y las 23 UTC | 14/12, 22:52 UTC: **fallo** por un 522 de Supabase, sin reintento. El del 15/12 aún no había corrido a las 22:45 UTC | Activo con retraso |
| Auditoría de integridad | Actions | Lunes, 05:47 UTC | Mismo retraso: el lunes 14 arrancó a las 23:31 UTC | 14/12 · correcta | Activo con retraso |
| IndexNow | Actions | Diario, 04:17 UTC | Mismo retraso: arranca entre las 18 y las 21 UTC | 14/12 · correcta | Activo |
| Smoke SEO de producción y precalentado | Actions, en cada despliegue | Por evento | 5.148 ejecuciones acumuladas. De las 100 últimas: 19 correctas, 66 omitidas y 14 canceladas. El precalentado dispara Supabase hasta 5.000–6.500 peticiones/min | 15/12 | Activo y **el mayor consumo** |
| CI (pruebas, build, migraciones) | Actions | En cada PR y push | Correcto | 15/12 | Activo |
| Pilotos de ingesta estructurada y de publicación | Actions | En PR o a mano | Correctos | 09/12 y 07/12 | Manual |
| QA (directorio, música) | Actions | En push | — | — | Manual |
| 7 workflows registrados desde ramas que no existen en main | Actions | — | Visibles en GitHub como activos | — | **Redundantes u obsoletos** |
| Refresco de la caché de hilos de la portada | Supabase pg_cron | Cada 15 min | 0,3 s, correcto | 15/12, 22:30 UTC | Activo |
| Vercel Cron | — | Ninguno | — | — | No existe |
| Funciones Edge de Supabase | — | Ninguna | — | — | No existen |
| Revalidación de caché | Acciones del Panel (78 archivos) | Al guardar | Selectiva por etiqueta o ruta | — | Activo |
| Sitemaps | `app/sitemap.js`, `app/sitemaps` | Al pedirlos | — | — | Activo |
| Novedades, Mi Hilo y calendarios .ics | Rutas de la web | Al pedirlos, con caché | — | — | Activo |
| Bandeja editorial, Importar e Ingesta estructurada y asistida | Panel | Manual | 15 lotes en `ready`; 8 documentos de ingesta asistida parados desde el 21/09 | 14/12 | Manual |
| Fotos y cuadrillas, propagación al publicar | Panel | Manual o al publicar | — | — | Activo |
| Analítica | GA4 y Vercel Web Analytics | Con consentimiento | — | — | Activo |
| Servidor Linux del propietario | Fuera del repositorio | Desconocido | — | — | **Sin inventariar** |

## 2. Problemas y redundancias detectados

1. **P1 · El cron de GitHub no sirve para tareas matinales.** El certificador «de las 06:23» llega de noche, y cuando falla no se reintenta.
2. **P1 · El precalentado tras cada despliegue es el mayor consumo.** Hay miles de ejecuciones y picos 20 veces por encima de lo normal en Supabase.
3. **P2 · Los resultados de las automatizaciones solo quedan en GitHub** (los artefactos se borran a los 14 días). El Panel no los ve.
4. **P2 · `sources.source_type` es incoherente.** El mismo concepto aparece escrito de varias formas: «Web oficial», «web», «website», «Web oficial de la Hermandad», «Prensa» y «press». Esto impide filtrar las fuentes oficiales.
5. **P3 · Siete workflows huérfanos** registrados en GitHub.
6. **P3 · La ingesta asistida tiene 8 documentos parados desde septiembre.**

## 3. Piloto: vigía de fuentes (PR #1588)

**Qué hace.** Toma las webs oficiales que Hilo ya tiene registradas (`entity_social_links`, website) de Hermandades y Bandas publicadas, sin crear ninguna tabla. Lee sus canales públicos: la API de WordPress y RSS/Atom.

- Respeta robots.txt, usa un agente identificado, hace 3 peticiones a la vez como máximo y corta a los 10 s.
- Extrae las convocatorias con reglas, sin IA ni OCR: tipo, fecha, hora, paso, evidencia literal y nivel de confianza.
- Pasa lo extraído por **el mismo motor que Panel → Ingesta estructurada**: resolución de entidades, duplicados contra lo publicado y certificador. No guarda nada.

**Resultados del 15/12 (ejecución 49666209058, 2 minutos):**

| | |
|---|---|
| Webs | 48: 34 con canal legible, 11 sin canal, 3 inaccesibles (HTTP 429, HTTP 500 y fallo de red) |
| Publicaciones de los últimos 60 días | 122 |
| Clasificación | 78 noticias sin acto, 30 ya pasadas, 7 sin fecha u otro dato, 18 citas futuras |
| Cruce con Hilo | **16 de las 18 ya estaban en Hilo y se reconocen como duplicado.** Por ejemplo, las 12 convocatorias de igualá, ensayo y retranqueo de los 3 pasos de la Cena, y el besamanos de la Macarena del 17 al 20/12 |
| Nuevas | 2, las dos con confianza baja y enviadas a revisión: el concierto de Navidad de Jesús Despojado (27/12), plausible, y una misa clasificada como «procesión», un falso positivo que queda contenido por la confianza baja |
| Datos inventados | 0 |
| Consumo | 286 peticiones de lectura (135 a webs, 151 a Supabase) y 4,6 MB |

**Idempotencia, verificada en Actions:**

- Segunda pasada con el estado de la primera: 0 publicaciones nuevas y 0 propuestas.
- Tercera pasada forzando todo: identificadores de propuesta idénticos y lotes idénticos, comparados con los identificadores renumerados.
- Una rectificación o cancelación nunca crea un acto: va a revisión con el motivo «actualizar el acto existente».

**Confianza:**

- **Alta:** tipo en el título, fecha y hora.
- **Media:** sin hora.
- **Baja:** tipo deducido solo del cuerpo. Va siempre a revisión.

**Limitaciones:**

- 5 blogs de Blogger tienen canal, pero el lector no extrae sus entradas. Queda pendiente.
- Las publicaciones solo con imagen (carteles) no se leen, porque no hay OCR.
- Las redes sociales no se consultan: no hay acceso legítimo sin pagar su API.
- El piloto no programa nada: se lanza en las PR del vigía o a mano.

## 4. Arquitectura propuesta (sin sistemas paralelos)

```
Fuentes oficiales ─┐
Colabora ──────────┤  (contributions → bandeja de aportaciones → alta precargada)
dot / Work / Claude┤  (JSON del contrato hilo-cofrade/ingesta/v1)
Panel (manual) ────┤
                   ▼
        Motor de Ingesta estructurada  ← el vigía entra aquí
   (resolución · duplicados · certificador)
                   ▼
   bulk_imports (staging, metadata.origin)  →  Bandeja editorial  →  Importar (Apply)
                   ▼                                                     ▼
            audit_log (historial)                Agenda · fichas · Programa · Mi Hilo
                                                 · Novedades · .ics · buscador
```

- **Registro central de ejecuciones:** cada ejecución se guarda como una fila de `audit_log` con `object_type = 'automation_run'` (nombre, duración, fuentes, novedades, propuestas, duplicados, errores y consumo). No hace falta una tabla nueva. El Panel 360 (fase E1) lo leería en `/panel/datos/automatizaciones`.
- **Propuestas a la Bandeja:** el vigía crearía un lote `staging` con `metadata.origin = 'vigia'` y su identificador estable por propuesta. La Bandeja ya muestra el antes y el ahora, las fuentes, los duplicados, los conflictos y el historial. Solo le faltaría mostrar la confianza, que se guardaría en `metadata`.
- **Ejecución programada con escritura:** para escribir hace falta la clave secreta, que no debe estar en GitHub. El camino a 0 € es una ruta protegida en Vercel (`/api/automation/<tarea>`, con un secreto propio) llamada por Vercel Cron o por GitHub. Así además se evita el retraso del cron de GitHub. **Requiere autorización:** es un cron nuevo y escribe en la base.
- **Distribución:** Agenda, fichas, Programa de Mano, Mi Hilo, Novedades, calendarios y buscador leen las mismas tablas (`events`, `cults`, `outings`). Una incorporación validada llega a todos sin volver a escribirla; la propagación ya se verificó en HC-PUBLISH-AUTO-01. El vigía no añade nada en esta parte.
- **Entrada rápida (0 €):**
  - `share_target` en el manifiesto, para compartir un enlace o un texto desde el móvil Android directamente a Ingesta estructurada;
  - un Atajo de iOS que abra la misma pantalla con el texto (Safari no admite `share_target`);
  - para carteles y capturas, seguir con la plantilla para ChatGPT o Claude que ya existe. El OCR en el navegador (Tesseract.js, gratuito) queda por evaluar.

## 5. Niveles

| Nivel | Qué | Estado |
|---|---|---|
| 1 · Automático | Certificador, integridad, IndexNow, vigía (detección y duplicados), calendarios | Existe. El vigía, solo en piloto |
| 2 · Semiautomático | Extracción y vinculación (vigía y motor), preparación de lotes | El motor existe; el vigía, en piloto |
| 3 · Supervisado | Apply, entidades nuevas, contratos, autorías, eliminaciones, aportaciones externas | Siempre en la Bandeja y en Importar, con decisión de administrador |

## 6. Hoja de ruta

| Paso | Contenido | Criterio de aceptación | Necesita |
|---|---|---|---|
| A1 | Este piloto (#1588) | Idempotencia verde; 0 escrituras | Revisión |
| A2 | Lector de Blogger; ampliar a los 188 dominios de tipo «Web oficial» de `sources` | Más del 80 % de las webs con canal legible; precisión de duplicados igual o mejor | Revisión |
| A3 | Normalizar `sources.source_type` | Un valor por concepto; copia de seguridad previa | **Autorización** (datos) |
| A4 | Ruta protegida en Vercel y registro en `audit_log` | Una ejecución deja su fila; se puede detener con una variable | **Autorización** (escritura) |
| A5 | Vigía programado (1 vez al día) que crea un lote `staging` en la Bandeja | Una segunda ejecución no crea lotes; 0 publicaciones automáticas | **Autorización** (cron nuevo) |
| A6 | Certificador e integridad por la misma ruta, con reintento | Llegan antes de las 07:00; tras un 5xx reintentan una vez | **Autorización** (cron) |
| A7 | Precalentado selectivo tras los despliegues | Pico de Supabase al menos 3 veces menor | Revisión |
| A8 | Limpieza de los 7 workflows huérfanos y de las ramas de auditoría | — | **Autorización** (borrado) |
| A9 | `share_target` y Atajo de iOS | Compartir un enlace abre Ingesta con el texto | Revisión |
