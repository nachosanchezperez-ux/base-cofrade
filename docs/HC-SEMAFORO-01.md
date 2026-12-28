# HC-SEMAFORO-01 · Semáforo de trabajo con Search Console

Panel → Datos → Semáforo. Responde a «dónde trabajar hoy» por municipio, Hermandad y Banda. Solo lee: sin tablas, migraciones, cron ni publicación.

## Qué mide

| Señal | De dónde sale |
|---|---|
| Color | Nota de Profundidad documental: rojo < 45, ámbar 45–64, verde ≥ 65 |
| Google | Impresiones de la URL en Search Console, 90 días. Va aparte y no cambia el color |
| Orden | Próximo acto (hasta 40) + apariciones en Google (hasta 30) + lo que falta (hasta 30) |
| Municipio | Rojo si ≥ 1/3 de sus fichas es roja; verde si no hay rojas y ≥ 1/2 son verdes |

«Sin apariciones» no significa «sin indexar»: una página puede estar indexada y no haberse mostrado. La indexación por URL exige otra API (Inspección de URL) y queda fuera de esta versión.

## Conectar Search Console (una vez, 0 €)

1. En Google Cloud, crear un proyecto y activar **Google Search Console API**.
2. Crear una **cuenta de servicio**, sin ningún rol, y una clave JSON.
3. En Search Console → Ajustes → Usuarios y permisos, añadir el correo de esa cuenta con permiso **Restringido**.
4. En Vercel, solo producción: `GSC_CLIENT_EMAIL` (campo `client_email`) y `GSC_PRIVATE_KEY` (campo `private_key`), esta marcada como sensible. `GSC_PROPERTY` solo si la propiedad no es `sc-domain:hilocofrade.es`.
5. Desplegar: las variables solo valen para despliegues nuevos.

La clave no se copia en el repositorio, en chats ni en el VPS. Sin ella, el Panel muestra «no configurado» y el resto funciona.

## Parar

Borrar las dos variables y desplegar, o quitar la cuenta de servicio en Search Console (efecto inmediato en la siguiente lectura; la caché dura 6 h). Para retirarlo todo, revertir la PR.

## HC-SEMAFORO-02 · Semana Santa

Dos vistas nuevas, y la primera es la que se abre por defecto:

- **Penitencia:** Pasos, Banda, Horario, Recorrido, Túnica y Escudo.
- **Bandas Semana Santa:** Contrato 2027, Dirección, Logotipo, Fundación y Web o redes. Entran las que tienen contrato para 2027 o tocaron en la Semana Santa de 2026.

Cada casilla dice «✓», «2026» (solo consta la última Semana Santa) o «—» (falta), y lleva a la pantalla donde se edita. Color: rojo si faltan tres o más, ámbar uno o dos, verde ninguno; un dato de 2026 no baja el color.

Usa las reglas del Programa de mano (`pairProvinceOutings`, `programmeSchedule`, `programmeMusicPeriods`, `SILENT`): al cambiar `PROGRAMME_YEAR` y las jornadas, el Semáforo pasa a la temporada siguiente. Un resumen genérico («Itinerario oficial con tránsito por la Carrera Oficial») no cuenta como recorrido.
