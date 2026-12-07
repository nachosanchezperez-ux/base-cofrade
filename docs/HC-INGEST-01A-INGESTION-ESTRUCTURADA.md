# HC-INGEST-01A · Ingestión estructurada sin coste adicional

Permite incorporar a Hilo Cofrade información que ya ha estructurado un asistente
(ChatGPT, Claude, Work) o un editor a mano, **sin llamar a ninguna API de IA de pago**.
El Panel solo lee el texto pegado, lo cruza con la base y prepara un lote del
importador gobernado **en borrador**. Nada se publica solo.

Panel → Datos → **Ingesta estructurada** (`/panel/datos/ingestion/estructurada`).

## Garantías

| Restricción | Cómo se cumple |
|---|---|
| Coste adicional 0 € | Sin APIs, sin VPS, sin dependencias nuevas. El piloto corre en GitHub Actions (gratuito en repositorio público). |
| Sin IA de pago | Ningún archivo del modo usa `OPENAI_API_KEY`, `fetch` ni `extractSourceAnalysis` (prueba `structured-ingest-no-ai`). El piloto registra todos los hosts contactados y falla si alguno no es Supabase. |
| Sin otro sistema de ingestión | Usa `document_imports` (misma tabla que la ingestión asistida, `model_name = estructurado:hilo-cofrade/ingesta/v1`, `target_entity_id` nulo) y el importador gobernado `bulk_imports`. |
| Sin tablas ni migraciones nuevas | Ninguna. Solo se habilitan en el importador tres tablas que ya existían y ya tenían política RLS de edición: `crew_event_steps`, `crew_event_agents`, `concert_event_bands`, y el valor `concert` de `events.event_category` (ya admitido por la base desde `20260916062208`). |
| Sin duplicar fuentes ni entidades | La ingestión **no crea fichas**: si una Hermandad, Paso o Banda no existe, el registro queda bloqueado. Las Fuentes se reutilizan por URL canónica (preflight `reuse`). |
| Sin publicación automática | Todas las filas se generan con `status = 'draft'`. Generar el lote no lo aplica: la aplicación sigue siendo un paso expreso en Panel → Datos → Importar. |

## Circuito

```
Asistente / editor ──► Pegar (JSON o texto) ──► Comprobar (sin guardar)
        ──► Preparar revisión: contrato + resolución de entidades → document_imports (review)
        ──► Revisión móvil: duplicados, avisos, certificador, decisiones del editor
        ──► Generar lote: bulk_imports (preflight) en borrador
        ──► Importar → Aplicar (paso expreso)  ──► fichas en borrador → publicar desde cada editor
```

## Qué reutiliza

| Pieza | Origen |
|---|---|
| Resolución de entidades | `attachResolutionSuggestions` de la ingestión asistida (#765/#888): nombres canónicos, nombres alternativos (`agent_names`, `band_names`) y contexto de la Hermandad. Se afina con: nombre popular y oficial de la Hermandad, localidad (descarta homónimas de otro municipio: «Silencio» de La Línea ≠ «El Silencio» de Sevilla; y, sin coincidencia segura, busca entre las Hermandades de esa localidad por sus palabras distintivas: «Montemayor») y Pasos/titulares de la propia Hermandad («Paso de palio»). |
| Duplicados | Mismas reglas que el alta rápida de la Agenda y que `agenda.duplicate-outing`: misma Hermandad + día + tipo. Cultos: se reutiliza el culto del mismo tipo de la Hermandad y solo se añade la edición (`cult_occurrences`). Igualás: misma Hermandad, día, tipo y Paso. Conciertos: misma banda, día y hora (la misma banda a otra hora, o dos actos a la misma hora en la localidad, solo avisan). Música: misma banda, Hermandad, Paso/posición y años solapados. También detecta un acto repetido dentro del mismo documento. |
| Formularios | Salidas y cultos se construyen con `quickOutingPayload` y `quickCultPayloads` (alta rápida de la Agenda): una salida importada es idéntica a una creada a mano. Igualás y conciertos siguen los campos de sus editores del Panel; cada registro enlaza a su editor. |
| Fuentes y relaciones | `sources` + `source_links` (`scope = structured_ingestion`) con la evidencia literal; `outing_entities`, `crew_event_steps`, `crew_event_agents`, `concert_event_bands`, `cult_entities`. |
| Certificador editorial (#1496, #1504) | `runCertifier` sobre una instantánea virtual: filas reales relacionadas + filas propuestas como si estuvieran publicadas. Se muestran las incidencias P0/P1/P2 de cada registro. Un P0 impide generar el lote hasta corregirlo o desmarcarlo. |
| Importador gobernado | `createBulkImportAction` → `appendBulkImportItemsAction` → `finalizeBulkImportAction` (preflight completo). |

### Corrección incluida en la ingestión asistida

`attachResolutionSuggestions` pedía `limit(6000)` y `limit(12000)`, pero PostgREST corta cada
respuesta en 1.000 filas: con 981 agentes, 800 imágenes y 580 pasos, la resolución podía
no ver candidatos. Ahora lee por páginas (`selectAllRows`). Afecta también, para bien, a la
ingestión asistida por URL.

## Contrato `hilo-cofrade/ingesta/v1`

### JSON (lo que devuelve el asistente)

```json
{
  "contrato": "hilo-cofrade/ingesta",
  "version": 1,
  "origen": "chatgpt | claude | work | manual",
  "fuente": { "url": "https://…", "titulo": "…", "tipo": "Prensa cofrade", "editor": "…", "fecha_publicacion": "2026-12-04" },
  "registros": [
    { "tipo": "iguala", "subtipo": "iguala", "hermandad": "Humildad y Pilar", "localidad": "Dos Hermanas", "paso": "Paso de palio", "capataz": "…", "fecha": "2026-12-13", "hora": "10:00", "lugar": "Casa Hermandad", "evidencia": "…" }
  ]
}
```

Se acepta pegado tal cual sale del chat (con texto alrededor y el bloque ```` ```json ````).

### Texto estructurado

```
FUENTE: https://…
TITULO: Convocatorias de diciembre

TIPO: culto
CULTO: Triduo
HERMANDAD: Sagrada Lanzada
LOCALIDAD: Sevilla
FECHA_INICIO: 15/12/2026
FECHA_FIN: 17/12/2026
HORA: 20:00
EVIDENCIA: Solemne Triduo del 15 al 17 de diciembre
---
TIPO: cambio_musical
…
```

Todo lo que va antes del primer `TIPO` es cabecera. Las listas se separan con `;`.

### Campos por tipo

| Tipo | Obligatorios | Opcionales | Destino |
|---|---|---|---|
| `iguala` | hermandad, fecha | subtipo (iguala, ensayo, muda, retranqueo, desarma, reunion_cuadrilla, acto_costalero), paso/pasos, capataz/capataces, hora, horario, lugar, localidad, notas, requisitos | `entities` + `events` (crew_call) + `crew_event_steps` + `crew_event_agents` |
| `culto` | culto, fecha_inicio (o fecha), hermandad (o localidad + titulo) | fecha_fin (≤15 días), titular, hora, horario, lugar, localidad, descripcion | `cults` (solo si la Hermandad no tiene ya ese culto) + `cult_occurrences` + `cult_occurrence_days` + `cult_entities` |
| `procesion` | fecha, hermandad (o localidad + titulo) | salida (tipo), caracter (ordinaria/extraordinaria), hora, hora_regreso, fecha_regreso, titulares, pasos, lugar, localidad, recorrido | `outings` + `outing_entities` |
| `concierto` | fecha, banda/bandas o titulo | subtipo (concierto, certamen, presentacion, estreno, encuentro, otro_musical), hermandad, hora, lugar, localidad, descripcion | `entities` + `events` (concert) + `concert_event_bands` |
| `cambio_musical` | hermandad, banda, posicion, desde (año) | hasta, paso, jornada, banda_anterior | `music_accompaniment_periods` |

Todos: `evidencia` (frase literal de la fuente, recomendada) y `fuente_url` (si difiere de la del documento). Cada registro necesita una fuente.

Fechas: `AAAA-MM-DD`, `DD/MM/AAAA` o «12 de diciembre de 2026». Horas: `HH:MM`, `21.00 h`, `21 h`; otra cosa se guarda como texto.

`is_current` de un cambio musical se calcula con la temporada vigente (`musicSeasonYear`): un contrato desde 2027 no aparece como «vigente» antes del Domingo de Ramos de 2027. Si la banda anterior sigue abierta en ese mismo sitio, se avisa con enlace a su ficha; **no se modifica**.

## Uso desde el móvil

1. «Copiar instrucciones» y pegarlas en el asistente junto con la noticia o el cartel.
2. Pegar la respuesta → «Comprobar» (no guarda nada) → «Preparar revisión».
3. En la revisión: filtros (Entrarán, Revisar, Ya existen, Bloqueados), una tarjeta por registro con casilla, datos, entidades (selector si hay dudas), duplicados enlazados a su editor, avisos y certificador. Barra fija abajo: «Guardar» (recalcula) y «Generar lote».
4. Abrir el lote en Importar y aplicarlo. Después, publicar desde cada editor.

## Piloto

`test/fixtures/hc-ingest-01a/`: diez documentos reales (Consejo de Bandas, Artesacro, El Pespunte, El Diario Cofrade, La Caja Cofrade, La Línea Cofrade, webs e Instagram de Hermandades) con igualás, cultos, procesiones, conciertos y cambios musicales, en JSON y en texto, con la autoría de ChatGPT, Claude, Work o manual.

- `test/structured-ingest-pilot-fixtures.test.mjs`: los diez se interpretan sin errores.
- `.github/workflows/structured-ingest-pilot.yml`: en cada PR que toque este módulo cruza los diez documentos con producción (solo lectura pública), valida cada fila del lote con las reglas del importador y publica el informe en el resumen de la ejecución.
- Local, con red: `node --import ./scripts/structured-ingest/register.mjs scripts/structured-ingest/pilot.mjs --out=pilot-report`.

## Limitaciones conocidas

- El piloto en Actions lee con la clave publicable: no ve borradores, así que un acto ya cargado en borrador no aparece como duplicado allí (en el Panel, con sesión, sí).
- El modo no crea Hermandades, Bandas, Pasos, capataces ni localidades: hay que crearlos antes en el Panel y pulsar «Volver a buscar entidades».
- La certificación previa usa el contexto de las Hermandades implicadas, no toda la base: las comprobaciones globales siguen en el certificador diario.
- `lugar` se guarda como texto (no se crean `places`).
- Aplicar el lote sigue en Panel → Datos → Importar, que no forma parte de este encargo.

## Reversión

Sin migraciones. Revertir el commit retira la página; las incorporaciones guardadas quedan en
`document_imports` (estado `review`/`discarded`) y los lotes en `bulk_imports`, sin efecto en la web.
Un lote ya aplicado deja filas en borrador que se archivan desde sus editores.
