# Mi Hilo Cofrade — pilot de cuentas

Este primer corte es una preview privada, no una activación pública. El juego anónimo se mantiene completamente operativo. No se añaden usuarios al panel editorial.

- Solo se muestra el acceso al área de cuenta en Vercel Preview si PUBLIC_HILO_ACCOUNTS_ENABLED=true.
- El piloto reutiliza Supabase Auth con enlace de acceso y las cookies SSR existentes.
- Los resultados son copias personales aportadas por el cliente; NO sirven como clasificación competitiva.
- Sincronización manual de partidas terminadas y racha, con una fila por usuario y reto, sin sobrescribir partidas existentes.
- La migración debe probarse primero en una base de datos de prueba separada. No aplicar en producción ni utilizar datos de otros usuarios.
- El enlace de acceso requiere permitir la URL de callback del entorno de QA en la configuración Auth de esa base de pruebas. No modificar la configuración de producción.
- Antes de activar: comprobar entrega de email, dos cuentas de prueba, aislamiento de datos, sincronización entre dos navegadores, cierre de sesión, enlaces caducados, política de privacidad, conservación y supresión completa de cuenta. El borrado completo de cuenta y los perfiles/favoritos generales requieren un siguiente corte.
- Los retos sociales, clasificación validada en servidor y enlaces de invitación exactos se desarrollarán en PR independientes.
