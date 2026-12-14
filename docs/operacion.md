# Operación técnica de FILO

## Componentes y límites

- GitHub Pages sirve la aplicación estática bajo `/Filo-app/`. `index.html`, `app.js` y `styles.css` contienen la interfaz. Las fuentes latinas y los iconos son locales.
- Supabase Auth gestiona credenciales y segundo factor. Las políticas por fila, los permisos de columnas y las funciones de PostgreSQL deben autorizar cada operación. Ocultar un botón es una ayuda visual. Los secretos de servicio nunca pertenecen al navegador ni a los informes.
- La disponibilidad se consulta en hora de Caracas. La base decide la reserva definitiva. Ante una respuesta incierta, consultar Mis citas y la agenda antes de repetir. Una suspensión impide reservas nuevas y conserva las anteriores. Una referencia de renovación duplicada no debe prorrogar otra vez la suscripción.
- El catálogo mantiene una copia temporal en memoria para filtrar. El cambio de sesión invalida las vistas privadas. El trabajador de servicio conserva una lista explícita de recursos y el SDK. Las consultas de usuarios y los enlaces de recuperación no deben guardarse en esa caché. El navegador gestiona por separado la sesión de Auth.
- La apertura sin red necesita una instalación previa. Las reservas, cancelaciones, acciones administrativas y cambios de horario requieren conexión. Nunca poner esas operaciones en una cola de reenvío automático.
- Aviso interno, suscripción del dispositivo y entrega del sistema operativo son pasos distintos. Comprobar el cierre de sesión con permisos revocados y red intermitente. Si no se confirma la baja en un dispositivo compartido, revocar el permiso del sitio antes de entregarlo.

## Cambio y publicación

1. Sincronizar el repositorio, revisar el estado de la rama y el alcance. No incluir datos, archivos de entorno, volcado de esquema ni enlaces privados en Git.
2. Para cambiar el SDK, comparar el UMD del CDN con el paquete de npm verificado, revisar los avisos de sus dependencias y actualizar URL y SHA-384 en HTML, trabajador y prueba de integración. No retirar la comprobación de integridad para resolver fallos de carga.
3. Cuando cambie un recurso de la aplicación, actualizar la versión de caché y sincronizar las rutas de HTML y `ASSETS`. Ejecutar pruebas estáticas y de navegador según el README. Usar el laboratorio ante cambios de contratos, autorización, SDK u operaciones de negocio.
4. Revisar el diff, conflictos, conversaciones y resultados del SHA exacto de la PR. Para cambios de bajo riesgo, integrar con todas las pruebas verdes. Solicitar autorización para cambios de producción de alto riesgo.
5. Comprobar las acciones de `main` y el despliegue de Pages del mismo SHA. Comparar bytes y respuestas HTTP de cada recurso publicado con los del commit. Probar en sesión nueva el catálogo público, la puerta de acceso y la instalación previa. Una respuesta 200 por sí sola no demuestra que se sirva la versión correcta.
6. Registrar SHA, pruebas ejecutadas y límites en el estado de la beta. Revisar con el [protocolo físico](dispositivos.md) los cambios que afecten a instalación, permisos o notificaciones.

## Incidencias y reversión

Ante acceso cruzado, entregas al usuario incorrecto o inconsistencias de agenda, detener nuevas invitaciones, registrar hora y versión de forma privada y aislar la causa con casos sintéticos. Conservar la evidencia mínima y avisar al responsable. No copiar datos de clientes a incidencias públicas.

Para un fallo de interfaz, preparar una PR que revierta los cambios afectados desde la última versión verificada. Mantener las correcciones de seguridad. Asignar a la caché una versión nueva, ejecutar las mismas pruebas y confirmar la actualización desde un dispositivo con la versión afectada. No borrar el almacenamiento del usuario como procedimiento habitual.

Si hay impacto en datos, detener la intervención y solicitar autorización para cualquier corrección, restauración o migración. El esquema del laboratorio carece de filas y no sustituye una copia de seguridad. Verificar antes del piloto la disponibilidad real de copias y ensayar recuperación aislada según el plan autorizado.
