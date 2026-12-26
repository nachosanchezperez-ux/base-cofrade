# HC-VIGIA-AUTOMATION-01 · Rotación, programación y parada del Vigía

Amplía `HC-AUTOMATION-01-VIGIA-Y-AUTOMATIZACIONES.md`. Sin tablas ni migraciones nuevas.

## Cómo elige las webs

Cada lote toma hasta 24, en este orden:

1. **Las que tocan:** nunca leídas o con más de 20 h desde el último intento, de la más antigua a la más reciente. Las que no tienen canal, cada 6 días.
2. **Si sobran plazas, las prioritarias:** Hermandades con un acto publicado en los próximos 7 días, si hace más de 4 h que se leyeron.
3. **Solo a mano:** se completa el lote con las más antiguas.

No hay cursor por posición, así que las altas y bajas del censo no hacen saltar ninguna.

- **Fallo temporal** (429, 5xx, sin respuesta, o una web que se leía y pierde su canal): se reintenta en los dos lotes siguientes, con un máximo de 4 plazas. Si persiste, espera su turno normal.
- **Sin tiempo:** la web que no llega a leerse queda la primera del lote siguiente.
- **Plazos:** 34 s para leer y 45 s en total. La función se corta a los 60 s.

El punto de control vive en `audit_log` (`automation_run`), por web: `h` huella, `at` última lectura correcta, `n` publicaciones, `t` último intento, `f` fallos seguidos, `s` motivo, `v` avisos ya comunicados.

## Cómo reconoce un cambio

Cada propuesta guarda en `analysis.vigia.facts` un resumen de sus citas y en `analysis.vigia.changes` el antes, el ahora y el motivo. En la lectura siguiente:

| Situación | Resultado |
|---|---|
| Misma cita y mismos datos | Duplicado: no se propone |
| Misma cita con otra hora, fecha final, lugar o recorrido | Rectificación, desmarcada, con el antes y el ahora |
| La cita desaparece y surge otra igual en otra fecha | Posible cambio de fecha, desmarcada y vinculada a la anterior |
| Cita añadida sin quitar las demás | Alta nueva |
| Acto que ya está en Hilo a otra hora (igualás, conciertos y salidas) | Comparación, desmarcada |
| Ya pendiente en Ingesta, en un lote sin aplicar o en Colabora | No se propone; si allí se descarta, vuelve a mirarse |

El recorrido solo se lee si viene rotulado («Itinerario: …»). Lugar y recorrido se comparan con lo que el vigía propuso antes, no con la ficha publicada.

**Avisos para leer.** Suspensiones, música, capataces, recorridos, sede y comunicados se reconocen por el título y se enseñan en Automatizaciones con su enlace. No crean propuesta, porque faltaría saber qué banda, qué paso o desde cuándo.

## Ejecuciones simultáneas

- La propuesta usa un `id` calculado a partir de sus citas: la clave primaria impide guardarla dos veces.
- La fila de la ejecución usa un `id` calculado a partir de la anterior: solo una puede ser la siguiente. La otra suma lo suyo al punto de control y lo intenta de nuevo.

## Activar la programación (pendiente de autorización)

1. Añadir a `vercel.json`, dentro de `crons`:

   ```json
   { "path": "/api/cron/source-watch", "schedule": "17 4,10,16,22 * * *" }
   ```

   En Madrid, 05:17, 11:17, 17:17 y 23:17 (en horario de verano, una hora más tarde).
2. Cambiar las tres pruebas que hoy impiden programarlo (`hc-automation-02`, `hc-automation-03` y `hc-vigia-activation-02`).
3. Crear en Vercel, solo para producción, `SOURCE_WATCH_ENABLED=true`. `CRON_SECRET` ya existe.
4. Fusionar y desplegar: la variable solo vale para despliegues nuevos.
5. Tras la primera hora programada, comprobar en Panel → Automatizaciones una línea nueva sin «a mano» y la próxima ejecución.
6. A las 24 h, comprobar «leídas en 24 h».

Si el censo pasa de unas 95 webs, hacen falta 6 lotes diarios (`17 0,4,8,12,16,20 * * *`).

## Parar y recuperar

- **Al momento:** Panel → Automatizaciones → «Pausar el vigía». Detiene las ejecuciones nuevas, a mano y programadas. La que esté en marcha termina, en menos de un minuto. Simular sigue disponible.
- **Definitivo:** quitar `SOURCE_WATCH_ENABLED` o la línea de `vercel.json` y desplegar.
- **Recuperar:** «Reanudar el vigía». Sigue por las webs más atrasadas, sin repetir propuestas. Tras un corte a mitad de ejecución no hay que hacer nada.
- **Volver a la versión anterior:** revertir la PR. El código anterior ignora los campos nuevos y empieza la rotación desde la primera web.
