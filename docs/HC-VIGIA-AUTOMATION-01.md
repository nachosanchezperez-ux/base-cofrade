# HC-VIGIA-AUTOMATION-01 · Rotación, programación y parada del Vigía

Amplía `HC-AUTOMATION-01-VIGIA-Y-AUTOMATIZACIONES.md`. Sin tablas ni migraciones nuevas.

## Cómo elige las webs

Cada lote toma hasta 16: primero las nunca intentadas y después las que llevan más tiempo sin intentarse. No hay cursor por posición, así que las altas y bajas del censo no hacen saltar ninguna.

- **Fallo temporal** (429, 5xx, sin respuesta): se reintenta en los dos lotes siguientes, con un máximo de 4 plazas. Si persiste, espera su turno normal.
- **Sin tiempo:** la web que no llega a leerse queda la primera del lote siguiente.
- **Plazos:** 34 s para leer y 45 s en total. La función se corta a los 60 s.

El punto de control vive en `audit_log` (`automation_run`), por web: `h` huella, `at` última lectura correcta, `n` publicaciones, `t` último intento, `f` fallos seguidos, `s` motivo.

## Cómo reconoce un cambio

Cada propuesta guarda en `analysis.vigia.facts` un resumen de sus citas. En la lectura siguiente:

| Situación | Resultado |
|---|---|
| Misma cita y mismos datos | Duplicado: no se propone |
| Misma cita, otra hora o fecha final | Rectificación, desmarcada, con el dato anterior |
| La cita desaparece y surge otra igual en otra fecha | Posible cambio de fecha, desmarcada y vinculada a la anterior |
| Cita añadida sin quitar las demás | Alta nueva |
| Igualá o ensayo que ya está en Hilo a otra hora | Comparación, desmarcada |

No detecta cambios de lugar ni de recorrido: el extractor todavía no lee esos datos.

## Ejecuciones simultáneas

- La propuesta usa un `id` calculado a partir de sus citas: la clave primaria impide guardarla dos veces.
- La fila de la ejecución usa un `id` calculado a partir de la anterior: solo una puede ser la siguiente. La otra suma lo suyo al punto de control y lo intenta de nuevo.

## Activar la programación (pendiente de autorización)

1. Añadir a `vercel.json`, dentro de `crons`:

   ```json
   { "path": "/api/cron/source-watch", "schedule": "17 4,16 * * *" }
   ```

   Son las 05:17 y las 17:17 en Madrid (en horario de verano, una hora más tarde).
2. Cambiar las dos pruebas que hoy impiden programarlo (`hc-automation-02` y `hc-automation-03`).
3. Crear en Vercel, para producción, `SOURCE_WATCH_ENABLED=true` y desplegar.
4. Comprobar en Panel → Automatizaciones la primera línea con origen programado.

## Parar y recuperar

- **Al momento:** Panel → Automatizaciones → «Pausar el vigía». Detiene las ejecuciones nuevas, a mano y programadas. La que esté en marcha termina, en menos de un minuto. Simular sigue disponible.
- **Definitivo:** quitar `SOURCE_WATCH_ENABLED` o la línea de `vercel.json` y desplegar.
- **Recuperar:** «Reanudar el vigía». Sigue por las webs más atrasadas, sin repetir propuestas. Tras un corte a mitad de ejecución no hay que hacer nada.
- **Volver a la versión anterior:** revertir la PR. El código anterior ignora los campos nuevos y empieza la rotación desde la primera web.
