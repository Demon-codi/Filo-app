# Operación técnica de FILO

## Componentes y límites

- GitHub Pages sirve la aplicación estática bajo `/Filo-app/`. `index.html`, `app.js` y `styles.css` contienen la interfaz. Las fuentes latinas y los iconos son locales.
- Supabase Auth gestiona credenciales y segundo factor. Las políticas por fila, los permisos de columnas y las funciones de PostgreSQL deben autorizar cada operación. Ocultar un botón es una ayuda visual. Los secretos de servicio nunca pertenecen al navegador ni a los informes.
- La disponibilidad se consulta en hora de Caracas. La base decide la reserva definitiva. Ante una respuesta incierta, consultar Mis citas y la agenda antes de repetir. Una suspensión impide reservas nuevas y conserva las anteriores. Una referencia de renovación duplicada no debe prorrogar otra vez la suscripción.
- El catálogo mantiene una copia temporal en memoria para filtrar. El cambio de sesión invalida las vistas privadas. El trabajador de servicio conserva una lista explícita de recursos y el SDK. Las consultas de usuarios y los enlaces de recuperación no deben guardarse en esa caché. El navegador gestiona por separado la sesión de Auth.
- La apertura sin red necesita una instalación previa. Las reservas, cancelaciones, acciones administrativas y cambios de horario requieren conexión. Nunca poner esas operaciones en una cola de reenvío automático.
- Si se interrumpe la red mientras FILO comprueba la sesión antes del envío, se descarta la hora seleccionada. Esperar a que vuelvan los horarios y elegir de nuevo.
- La espera de cada solicitud de horarios, envío y verificación de la cita se limita a 15 segundos mientras la página está activa. Un vencimiento tras enviar puede indicar que se perdió la respuesta de una operación ya guardada. **Verificar mi cita** solo consulta la cita de la cuenta, barbería, barbero, servicio y hora elegidos. Si no se puede confirmar, revisar **Mis citas** antes de intentar otra reserva.
- Cerrar el formulario durante un envío no cancela la reserva. Al volver a la misma barbería en esa pestaña, un envío aún pendiente conserva la selección bloqueada. El seguimiento permanece en memoria y se pierde al recargar o cerrar sesión. Si se cerró la aplicación, consultar **Mis citas** al volver.
- Si al cancelar aparece **Verificar cancelación**, recuperar la conexión y pulsar ese botón. Este paso solo consulta el estado. Si la cita sigue pendiente o confirmada, volver a abrir **Mis citas** y revisar la hora y el local antes de decidir si se cancela. Si no se puede comprobar, consultar la agenda de la barbería.
- Aviso interno, suscripción del dispositivo y entrega del sistema operativo son pasos distintos. Comprobar el cierre de sesión con permisos revocados y red intermitente. Si no se confirma la baja en un dispositivo compartido, revocar el permiso del sitio antes de entregarlo.

### Acceso de administración

1. Usar una cuenta con el rol administrativo ya autorizado. Si aún no tiene autenticador, abrir **Cuenta → Configurar verificación en dos pasos** en un dispositivo privado. Guardar la clave solo en el autenticador y confirmar el código de seis dígitos. No enviar la clave, el código ni capturas al soporte.
2. Abrir **FILO ADMIN**. Si la sesión aún no tiene el segundo factor verificado, introducir el código actual. Si se cancela o falla la comprobación, el panel debe permanecer cerrado. Ante la pérdida del autenticador, escalar al responsable de seguridad para verificar identidad y titularidad. Mantener las políticas de acceso durante la recuperación.
3. Antes de confirmar una suspensión, reactivación o renovación, comprobar el nombre del local en el diálogo. Cambiar de local descarta el motivo y los datos de pago sin enviar. Si se interrumpe la conexión, consultar el historial antes de iniciar otra operación.

### Avisos en teléfonos compartidos

El trabajador de servicio solo muestra el nombre de la aplicación y textos predefinidos. Puede indicar una confirmación o cancelación. Un texto no reconocido se sustituye por «Tienes una nueva notificación». El detalle se consulta en la campana tras iniciar sesión. El emisor debe seguir excluyendo datos personales del mensaje y de la etiqueta.

Al desactivar avisos, cerrar sesión o cambiar de cuenta, FILO solicita al navegador que retire los avisos visibles de esa instalación. Esta acción conserva la campana y sus estados de lectura. Si el sistema no permite consultar o retirar avisos, pueden quedar visibles en el teléfono. Comprobar el panel antes de prestar el dispositivo. La baja de la suscripción y la retirada de avisos ya entregados son operaciones separadas.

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

## Recuperación de imágenes y base de datos

[Procedimiento cifrado para Supabase Free](recuperacion.md) · ensayo local, límites y autorizaciones.

La copia lógica de PostgreSQL cubre los metadatos del almacenamiento. Para recuperar un archivo se necesita también su contenido. Antes de aceptar datos reales, acordar con el responsable qué se conserva, dónde, durante cuánto tiempo y quién puede autorizar una restauración.

1. Inventariar las copias disponibles en el plan vigente. Documentar fecha del último respaldo recuperable y si incluye tablas de Auth, datos de la aplicación y archivos.
2. En una prueba autorizada, conservar por separado los archivos y un inventario privado con ruta, tamaño, tipo y huella de integridad. Proteger copias, metadatos y registros de acceso.
3. Restaurar en un destino aislado sin envíos a terceros. Confirmar tablas, claves, restricciones, políticas, funciones y acceso por rol antes de habilitar tráfico.
4. Restituir los objetos que corresponda conservar. Comparar sus bytes, permisos y visibilidad con el inventario y comprobar el aislamiento entre establecimientos. Respetar las bajas y solicitudes de eliminación posteriores a la fecha del respaldo.
5. Medir tiempo de recuperación y pérdida máxima de datos. Documentar el resultado sin identificadores. No sobrescribir producción ni redirigir usuarios sin autorización.

El ensayo de [Storage y PostgreSQL del laboratorio](../tests/lab/README.md) solo utiliza información ficticia y no acredita la existencia de copias alojadas.

## Comprobación de la tasa de referencia

1. Antes de habilitar reservas reales, confirmar la fuente autorizada y la fecha de vigencia para Venezuela. La interfaz administrativa permite consultar el sitio del BCV y registrar manualmente una tasa con segundo factor. Confirmar por separado si existe una carga programada y qué fuente utiliza.
2. Comparar la fecha y el valor con el registro que se muestra al reservar. La aplicación solicita la última tasa con fecha no futura. El cálculo de antigüedad usa la fecha de Caracas y acepta de cero a cuatro días inclusive. Anotar fecha y resultado en el registro operativo, sin datos del cliente.
3. En el laboratorio, usar un servicio ficticio de USD 7 y una tasa de 20 Bs./USD. Se espera una estimación de Bs. 140,00. Con una tasa de cinco días de antigüedad o una consulta que falla, debe quedar visible la referencia en USD y mantenerse disponible la reserva. No introducir tasas ficticias en la plataforma alojada.
4. Si hay una discrepancia, no aprobar la validación. Comprobar la fuente, la fecha de vigencia y si el registro ya existe antes de reintentar. La corrección de un registro real necesita autorización. La conversión es orientativa y el pago del cliente se realiza en el local.

El [ensayo de recuperación en un clúster vacío](../tests/lab/README.md#recuperación-en-un-clúster-vacío) permite verificar la base y el acceso con cuentas ficticias. Para recuperar datos alojados se necesita un destino autorizado, un inventario privado de los objetos y un plan de tratamiento de sesiones, bajas y solicitudes posteriores al respaldo.

## Renovación de barberías en bolívares

1. Identificar el local y comprobar en la cuenta receptora el importe, la referencia completa y la fecha efectiva del abono por Pago Móvil en Venezuela. Una captura enviada por la barbería no acredita por sí sola el ingreso. La fecha de registro en FILO puede ser posterior.
2. Verificar en el [BCV](https://www.bcv.org.ve/) la tasa oficial de bolívares por dólar vigente en esa fecha. Multiplicarla por 5 para obtener la referencia mensual. La estimación de la pantalla de reservas corresponde a los servicios del local.
3. Comparar el resultado con el ingreso acreditado. Si falta la tasa, la fecha es dudosa o hay una diferencia de importe o redondeo, dejar pendiente la renovación hasta aclararla. No sustituir la tasa por la del vencimiento o la del registro.
4. Registrar en FILO ADMIN los bolívares efectivamente recibidos y la referencia verificada. Revisar la confirmación antes de aceptar. El registro actual guarda el momento de la operación administrativa. La fecha efectiva y la tasa aplicada se comprueban manualmente.

Ejemplo ficticio para el laboratorio. Si la tasa vigente el día del pago fue de 20 Bs./USD y al registrarlo es de 21 Bs./USD, la referencia de esa renovación es de Bs. 100.

### Pago Móvil y privacidad

Antes del primer cobro, verificar el canal de WhatsApp Business de FILO para comunicar en privado los datos del beneficiario y recibir la referencia de la barbería. No publicar esos datos en Git, en archivos de la aplicación ni en páginas abiertas. No pedir contraseñas, claves dinámicas ni códigos de autorización. En el campo de referencia conservar todos los dígitos, incluidos los ceros iniciales.

Si la referencia ya figura en el historial o la respuesta se interrumpe, consultar el historial antes de reintentar. Si dos abonos parecen tener la misma referencia, detener la renovación y conciliar con el banco. No modificar la referencia para forzar el registro. FILO registra el pago que verifica el administrador y no inicia una transferencia bancaria.

### Activación de WhatsApp Business

1. Hasta que el titular autorice la publicación del número oficial, mantener `FILO_WHATSAPP` vacío en `app.js`. En «Mi suscripción» solo se permite preparar y copiar el texto. Nunca elegir un destinatario por defecto ni usar el teléfono de una barbería.
2. Confirmar que el titular controla la cuenta comercial y que acepta que el número figure en los archivos públicos. Configurar exclusivamente sus dígitos internacionales, sin signo ni separadores. Actualizar la versión de la PWA y comprobar la instalación anterior. FILO Lab elimina el contacto y la dirección externa al preparar sus archivos.
3. Verificar en ambos sistemas con un local ficticio y sin enviar mensajes. Debe abrirse la conversación oficial con el nombre del negocio y la referencia vacía. Volver a FILO debe conservar la suscripción. No adjuntar comprobantes reales en pruebas.
4. Antes de aceptar documentos, concretar quién accede al buzón, el plazo de conservación, el tratamiento de copias y el canal para solicitar eliminación. Revisar la información sobre terceros con asesoría local.

La estimación solo utiliza una tasa registrada con fecha de hoy en Caracas. Cerrar y volver a desplegar «Preparar renovación» actualiza la consulta. Si no hay dato de hoy se remite al BCV. El pago y la verificación bancaria siguen siendo manuales.

### Entrega de correos antes de invitar a barberías

Comprobar en la configuración de Auth si hay un servidor SMTP propio activo. El [servicio predeterminado de Supabase](https://supabase.com/docs/guides/auth/auth-smtp) solo envía a integrantes del equipo del proyecto. No incorporar a los clientes al equipo para probar correo. Una entrega a un administrador tampoco demuestra que una barbería pueda registrarse.

Con un remitente autorizado y un buzón de prueba externo al equipo, verificar la confirmación y la recuperación por separado. Revisar recepción, enlace de vuelta a FILO, uso único y acceso posterior. Registrar solo el resultado, el entorno y el código de error si lo hay. No guardar direcciones, enlaces, tokens ni capturas del mensaje. Si no hay un canal de entrega autorizado, mantener pendientes las invitaciones externas.

### Activación de Google en FILO

El proveedor debe configurarse por separado. La aplicación consulta los ajustes públicos de Auth al abrir Cuenta como invitado en la página publicada. El botón solo aparece con Google habilitado. La aplicación no envía contraseñas de Gmail ni necesita una contraseña de aplicación.

1. En [Google Cloud](https://console.cloud.google.com/), elegir o crear un proyecto para FILO sin habilitar facturación. En Google Auth Platform configurar la marca, el contacto de soporte y la audiencia externa en modo de prueba. Añadir solo usuarios de prueba autorizados. Usar únicamente los permisos básicos de identidad, correo y perfil.
2. Crear un cliente OAuth de tipo **Aplicación web**. El origen web es `https://demon-codi.github.io`. La URI de redirección autorizada debe coincidir exactamente con la que figura en el proveedor Google de Supabase, de la forma `https://<proyecto>.supabase.co/auth/v1/callback`.
3. En Supabase, en Authentication → URL Configuration, conservar las rutas de correo y añadir la URL exacta `https://demon-codi.github.io/Filo-app/google.html` a Redirect URLs, sin comodines. El sitio de FILO sigue siendo `https://demon-codi.github.io/Filo-app/`.
4. Introducir el identificador y el secreto de Google exclusivamente en el panel del proveedor Google de Supabase. Mantener las comprobaciones de identidad y nonce. No copiar secretos a Git, chats o capturas. La clave publicable del navegador no es el secreto de Google. Habilitar el proveedor solo cuando estén preparadas las rutas y las cuentas de prueba.
5. Probar desde Safari o Chrome, fuera de navegadores integrados. Comprobar cancelación, retorno a FILO, perfil de cliente, ausencia de privilegios, cierre de sesión y segundo inicio con la misma cuenta. Verificar en un entorno aislado la vinculación de identidades con correo verificado antes de incluir cuentas existentes. Revisar el retorno a la PWA instalada por separado, pues el almacenamiento puede diferir.
6. Si el retorno falla, deshabilitar Google en el panel y recargar FILO. Mantener el acceso por correo y los datos de cuentas existentes. Evitar dejar usuarios con una única identidad sin acceso durante la reversión.

Referencias de Supabase sobre [Google](https://supabase.com/docs/guides/auth/social-login/auth-google) y [vinculación de identidades](https://supabase.com/docs/guides/auth/auth-identity-linking).

### Contraseñas · v71

Registro y cambio mediante recuperación aceptan desde 8 caracteres Unicode hasta 72 bytes, sin exigir mayúsculas, cifras ni símbolos. FILO mantiene la consulta de filtraciones con huella parcial y el MFA administrativo. El laboratorio usa el mismo mínimo. En Supabase alojado verificar por separado el mínimo de 8 y la ausencia de reglas de composición. La comprobación de filtraciones de la aplicación no cubre solicitudes directas a Auth.
