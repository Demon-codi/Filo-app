# Pruebas físicas de FILO

La emulación en CI no acredita instalación ni entrega push. Usar teléfonos de prueba, cuentas sintéticas separadas y autorización de sus titulares.

## 27/12/2026 · Black Barber Studio (DEMO) · FILO v71

**Prueba física comunicada por el titular.** Cliente en iPhone y propietaria en Android. Reserva y cancelación exitosas. En Android el primer aviso apareció al abrir FILO unos cinco minutos después. El segundo llegó con la pantalla bloqueada al cabo de un minuto aproximadamente. La cancelación solo apareció en el historial tras actualizar manualmente. No se midió la latencia del iPhone.

**Comprobación de solo lectura, hora de Caracas.** Cinco eventos distintos en el local ese día. El cliente recibió en su historial confirmación, recordatorio de cita y cancelación. La propietaria recibió nueva reserva y cancelación. Cinco entradas de cola marcadas como enviadas al primer intento, sin destinatarios cruzados ni duplicados por cita, destinatario y tipo. RLS limita la lectura al destinatario autenticado. El estado de envío no acredita la visualización física.

Ambos avisos de la propietaria entraron en cola en el mismo segundo de su creación. El primer ciclo programado posterior comenzó a los 15 y 50 segundos respectivamente y terminó correctamente. El proceso corre cada minuto. No se registra el instante de visualización en Android y el siguiente intento programado no equivale a la entrega. No se pudo atribuir la primera demora a una causa concreta.

**Regla verificada en Supabase.** Cada 15 minutos se buscan citas confirmadas con inicio estrictamente futuro y a 24 horas o menos. Solo el cliente recibe el recordatorio, una vez por ID de cita. Si reserva dentro de la ventana puede recibirlo poco después de confirmar. Una cita cancelada antes del ciclo queda fuera. Para una barbería activa y una suscripción sin suspensión se toma el mayor vencimiento entre prueba y pago. Si es futuro y faltan como máximo tres días, se avisa a la persona propietaria una vez por local y vencimiento. Ambas inserciones descartan conflictos de clave.

**Corrección v72 en pruebas.** Al volver, la v71 solo consultaba el contador y el clic push solo enfocaba o abría la app. Ahora el retorno y el aviso del trabajador de servicio actualizan también el historial abierto. Con el historial cerrado se conserva la consulta al abrirlo. La señal no contiene datos privados ni marca avisos como leídos. Se agrupan eventos simultáneos y se descartan resultados de sesiones anteriores.

**Regresión pendiente en teléfonos.** Con datos de prueba, dejar abierta la campana de Android, bloquear y cancelar desde iPhone. Volver sin tocar el aviso y comprobar la cancelación sin pulsar Actualizar. Repetir con otra cita tocando el aviso. Comprobar una sola tarjeta por evento y que siga sin leer. Comparar la hora de generación, aparición y apertura sin guardar identificadores. Las pruebas de navegador no certifican la entrega física.

## Resultado físico registrado el 15 de diciembre de 2026

**iPhone · Aviso local de FILO Lab · Superada.** La persona que hizo la prueba confirmó que el sistema solicitó permiso, recibió la notificación local y FILO se abrió al tocarla. La sesión de referencia corresponde a la versión v19 de FILO Lab, basada en `f241746`. No se registraron el modelo ni la versión exacta de iOS.

**iPhone · Aviso remoto de FILO Lab · Recepción y apertura confirmadas en el segundo intento.** El titular no recibió el primer aviso. Al repetir la prueba recibió la notificación y FILO se abrió al tocarla. El servidor seguía sirviendo el cliente de `1ce352d`. Se desconoce la causa del primer fallo y no se registró el estado de la pantalla ni el tiempo de entrega.

**iPhone · Cancelación con aviso vinculado · Superada en FILO Lab.** Con la versión `0cbb47e`, el titular confirmó que funcionó el recorrido solicitado de cancelación y recepción con el iPhone bloqueado. La base ficticia confirmó la cancelación de la cita preparada. El laboratorio registró dos envíos aceptados y un rechazo anterior. El registro agregado no identifica qué respuesta corresponde a cada cita.

**iPhone · Creación de reserva con aviso vinculado · Superada en FILO Lab.** El titular confirmó el recorrido de recepción y apertura al tocar el aviso con la versión v20 basada en `4b4f294`. Durante la prueba se registraron una reserva confirmada, un aviso interno del cliente y una aceptación del proveedor. El resultado corresponde a esa prueba con activación voluntaria.

**Android · Instalación y aviso de creación de reserva · Superados en FILO Lab.** El titular confirmó que pudo instalar FILO Lab, recibió la notificación de la reserva de prueba y abrió FILO al tocarla. Se utilizó la PWA v21 de `42efc6a`. La sesión empezó tras recuperar el servidor privado de un error 503. No se registraron la versión del sistema ni del navegador, el estado de bloqueo o el tiempo de entrega.

**Android · Aviso al cancelar · Primer intento fallido.** El titular informó que el aviso no llegó. Las reservas ficticias quedaron canceladas y los avisos internos se generaron. El proveedor aceptó los envíos de la sesión. El diagnóstico anterior no permite identificar la entrega individual en el teléfono.

**Android · Acceso recuperado y nueva prueba de avisos en FILO Lab v2.** El titular confirmó que pudo entrar con el perfil ficticio y que la prueba de notificaciones funcionó. En esa sesión se creó y canceló una cita. Hubo un aviso interno por operación y el proveedor aceptó dos envíos vinculados a eventos. Ese resultado fue global. La cancelación con pantalla bloqueada se comprobó por separado el 17 de diciembre.

## Resultados físicos del 16 de diciembre de 2026

**Android · Detener un aviso pendiente · Superada en el módulo aislado de FILO Lab.** El titular confirmó el resultado en el teléfono. El servidor registró dos avisos programados para 30 segundos y los canceló a los 2,747 y 2,737 segundos. Pasó más de un minuto tras cada baja sin que el módulo registrara un envío. Esta prueba cubre la interrupción del aviso antes del envío. El cambio de cuenta se comprueba por separado.

**Android · Reactivación y apertura · Superada en el módulo aislado de FILO Lab.** Después de las dos cancelaciones se programó un aviso de 30 segundos. El proveedor aceptó un envío. El titular confirmó que recibió un solo aviso y que FILO se abrió al tocarlo. El registro del servidor mide el tiempo hasta la aceptación del proveedor. La hora exacta de recepción en el teléfono se desconoce.

**iPhone · Detener un aviso pendiente · Superada en el módulo aislado de FILO Lab.** El titular confirmó que la prueba de desactivación tuvo éxito. La cola canceló el aviso 2,292 segundos después de programarlo, antes del plazo de 30 segundos. Durante el minuto de observación no se registró ningún envío al proveedor. Se probó con una sesión efímera sin acceso a Supabase.

**iPhone · Cambio de perfil con envío pendiente · Superada en FILO Lab.** El titular confirmó que al cerrar la sesión del cliente y entrar como propietario en el mismo iPhone no llegó el aviso del cliente. El laboratorio registró un aviso programado y su cancelación antes del envío. Auth local confirmó el orden de acceso de los dos perfiles ficticios.

**Android · Cambio de perfil con envío pendiente · Superada en FILO Lab según el resultado comunicado.** Tras solicitar la repetición en Android, el titular confirmó que la prueba fue exitosa. La segunda programación pasó a cancelada antes del envío. Auth local confirmó que se accedió primero como cliente y después como propietario. La atribución a Android se basa en el ensayo solicitado. El registro del servidor no identifica el sistema operativo.

## Resultado físico del 17 de diciembre de 2026

**Android · Cancelación con pantalla bloqueada · Superada según el titular.** Tras corregir la reactivación en FILO Lab, el titular confirmó el éxito del recorrido de cancelación con A en Android y B en iPhone. El registro del laboratorio muestra dos activaciones y un único envío aceptado por el proveedor. La recepción física se acredita por el informe del titular. El contenido visible en la pantalla bloqueada y la apertura desde el aviso no se detallaron por separado.

La prueba de un evento nuevo para la cuenta anterior se superó en ambos sentidos con el envío voluntario de FILO Lab. Falta comprobar el despachador alojado.

## iPhone · FILO pública v26 · Apertura sin red y recuperación del catálogo

En la versión de la [PR 44](https://github.com/Demon-codi/Filo-app/pull/44) el titular abrió FILO desde el icono. En Cuenta se vieron «Abierta desde el icono · Versión 26» e «Interfaz guardada para abrir FILO sin conexión». La apertura en modo avión mostró la interfaz y el aviso de conexión no disponible. Al recuperar la red, el aviso desapareció y el catálogo volvió automáticamente, sin recarga manual.

El recorrido fue como invitado. Se verificó el arranque independiente. No se documentó si era una instalación desde cero. La reconexión antes de confirmar una reserva se probó posteriormente en FILO Lab v44. Ver la [matriz de ejecución](#matriz-de-ejecución).

## iPhone · Actualización de v26 a v27

Tras la publicación de la [PR 46](https://github.com/Demon-codi/Filo-app/pull/46), el titular completó la reapertura desde el icono. En **Cuenta → Instalación y uso sin conexión** se observó «Abierta desde el icono · Versión 27» e «Interfaz guardada para abrir FILO sin conexión». La misma comprobación anterior mostraba la versión 26.

Queda confirmado el cambio de versión en el iPhone. El arranque en modo avión se comprobó en v26. La conservación de una preferencia se verificó en la prueba automatizada de actualización, sin una preferencia física de referencia en esta sesión de invitado. Para completar ese punto, comparar una preferencia existente antes y después de una futura actualización en el entorno de prueba. No hace falta repetir la apertura de v27.

## Preparación

1. Registrar el SHA que se va a probar, modelo, sistema, navegador y red. Usar hora automática y verificar la zona de Caracas. Repetir el horario de una cita con un teléfono en otra zona.
2. En la web pública limitarse a instalación, navegación de invitado y apertura sin red. Para cuentas, correos y avisos hace falta un origen HTTPS de pruebas con configuración independiente de Auth, API, almacenamiento y entrega push. Verificar el destino antes de introducir datos. Servir el repositorio sin adaptar su configuración conecta con producción.
3. El laboratorio Docker no publica puertos y su correo es interno. No abrir su base ni reenviar puertos. Si falta el entorno HTTPS aislado, registrar los casos afectados como bloqueados.
4. Usar dos teléfonos o perfiles aislados para cliente y propietario. Mantener la administración en otra sesión con MFA. Evitar contactos, ubicaciones, fotos y pagos reales.

## Instalación y apertura sin red como invitado

Usar [FILO en GitHub Pages](https://demon-codi.github.io/Filo-app/) en cada teléfono. No se necesita FILO Lab, cuenta, permiso de avisos ni reserva.

1. Abrir en Safari (iPhone) o Chrome (Android). Si ya hay un icono de **FILO** de esa dirección, conservarlo. Si hace falta instalar, elegir Compartir → Agregar a inicio en iPhone o el menú de Chrome → Instalar aplicación en Android. Si se ofrece «Abrir como app web», activarlo.
2. Entrar desde el icono. En **Cuenta → Instalación y uso sin conexión** comprobar «Abierta desde el icono», la versión y «Interfaz guardada». Si hay versiones distintas, cerrar y abrir con conexión. Si persiste, registrar el mensaje antes de seguir.
3. Cerrar la aplicación, activar modo avión y comprobar que el Wi-Fi también esté apagado. Abrir desde el icono. Deben verse FILO y el aviso de falta de conexión. Si aparece una página de error del navegador, anotar el sistema y la versión.
4. Restaurar la conexión. Comprobar si vuelve el catálogo y anotar si hizo falta volver a abrir. No registrar este paso como reconexión durante una reserva.

Para acreditar una actualización hacen falta dos versiones observadas en la misma instalación y conservar las preferencias. Si se acaba de instalar, dejarla para la próxima publicación. El indicador revisa los once recursos locales de la versión activa al desplegar la sección. No certifica el arranque físico ni la disponibilidad de los servicios externos.

## Reserva con respuesta interrumpida

Solo cuando el responsable haya activado la [pérdida controlada de respuesta](../tests/lab/README.md#prueba-privada-desde-dos-dispositivos) en un laboratorio privado nuevo.

1. Mantener Internet conectado. Entrar en **Cuenta → Probar como cliente** y abrir **FILO Laboratorio**.
2. Elegir una fecha próxima y una hora disponible. Anotar ambas. Pulsar **Confirmar reserva** una sola vez. El laboratorio interrumpe la respuesta automáticamente.
3. Si aparece **Verificar mi cita**, pulsar ese botón. Si se ofrece otra hora, detenerse sin hacer otra reserva. Consultar **Mis citas** y comprobar que hay una sola cita confirmada para esa fecha y hora.
4. El responsable comprueba que el laboratorio registró el corte y coteja el turno en la agenda del propietario. Sin constancia del corte, el ensayo no es concluyente. El cambio físico de Wi-Fi a datos se registra por separado.

## Medir el catálogo con datos móviles

1. Desactivar Wi-Fi y comprobar que hay datos móviles. Abrir [Medir FILO](https://demon-codi.github.io/Filo-app/?medir=1) en Safari o Chrome y mantener la pestaña visible. Basta con entrar como invitado.
2. Anotar el tiempo de **Catálogo listo**, el de consulta y el dato de transferencia si aparece. Si indica **Sin medición** o **Medición interrumpida**, registrar ese mensaje.
3. Pulsar **Volver a medir** una vez y anotar el segundo resultado. Compartir solo las cifras o el recorte del panel. Restablecer el Wi-Fi.

La recarga puede aprovechar la caché. No equivale a abrir la aplicación instalada desde el icono. No hace falta iniciar sesión ni reservar.

## Sesión privada de FILO Lab

Usar la [vista privada del laboratorio](../tests/lab/README.md#prueba-privada-desde-dos-dispositivos) únicamente con el titular del entorno. Abrir el enlace en Safari o Chrome y verificar el encabezado **FILO Lab · Prueba privada**. Si solicita credenciales personales dentro de FILO, detenerse. El portal puede pedir al titular que inicie sesión antes de abrir la vista. No compartir esa sesión.

1. Instalar desde el navegador y abrir desde el icono **FILO Lab**. Anotar si el portal solicita acceso al abrir la PWA. Mantener ambos dispositivos conectados al mismo laboratorio.
2. En Cuenta seleccionar **Probar como cliente** en uno y **Probar como propietario** en el otro. Los dos perfiles son ficticios. Las pruebas de preparación pueden dejar citas anteriores y avisos de ejemplo.
3. Reservar en **FILO Laboratorio** para mañana entre las 09:00 y las 13:00 de Caracas. Consultar la misma fecha en FILO Business desde el otro dispositivo. Cancelar y verificar el aviso de cancelación en la campana del cliente.
4. Abrir de nuevo sin red. Reconectar y comprobar la agenda y las citas antes de reintentar una reserva. Los tiempos del adaptador local no representan el rendimiento del servicio alojado.
5. Con **Probar aviso local**, comprobar el permiso, la presentación del aviso por el sistema y la reapertura al tocarlo. Se genera en el dispositivo. Mantener pendientes la suscripción, el envío y la entrega push remota, la baja en el proveedor y el correo real. No registrar el aviso local como entrega remota.
6. Cerrar ambas sesiones y retirar la instalación de prueba al terminar. La copia sin conexión puede seguir visible después del cierre del laboratorio. Para probar una actualización se requiere otra versión en el mismo origen.

### Si no se puede entrar en Cuenta

La aplicación instalada puede mostrar una copia guardada aunque el servidor de prueba o la sesión del portal ya no estén disponibles. Comprobar que hay conexión y abrir la entrada privada del entorno en el navegador habitual del titular. Si aparece **Volver al portal privado**, tocarlo. El enlace vuelve a la raíz del mismo portal, fuera del ámbito de la aplicación instalada. Comprobar la sesión del titular solo en el portal. Al regresar, usar **Cuenta → Probar como cliente**. No introducir contraseñas en FILO Lab ni compartir la dirección privada.

Si el servicio indica demasiados intentos, esperar unos minutos. Si no se recupera, registrar únicamente el mensaje que aparece bajo **Mi cuenta** y comprobar la vigencia del laboratorio. Evitar reinstalar, borrar datos del navegador o cambiar los permisos de notificaciones para resolver el acceso.

### Aviso remoto opcional

1. Abrir FILO Lab desde el icono instalado y comprobar que aparece **Prueba de aviso remoto**. Si falta, volver a abrir con conexión y comprobar que la sesión privada incluya el emisor.
2. En **Cuenta**, seleccionar **Probar como cliente**. Cerrar el cuadro de cuenta sin cerrar sesión.
3. Pulsar **Programar aviso en 30 s** una vez. Si se indica que hay una suscripción anterior, pulsar **Desactivar** y volver a programar.
4. Esperar el texto **Aviso programado**. Salir de la aplicación sin cerrar sesión, bloquear el teléfono y esperar un minuto. Comprobar si aparece **Aviso remoto de prueba**. Tocarlo y registrar si se abre FILO Lab.
5. Si no aparece, volver desde el icono sin cerrar la sesión y copiar solo el mensaje bajo el botón. Hacerlo antes de desactivar, cambiar de perfil o reiniciar el laboratorio. Un error de suscripción ocurre antes de programar. Un corte o una espera agotada puede dejar el resultado incierto. Si el proveedor aceptó el mensaje, comprobar el centro de notificaciones y los modos de concentración. No repetir el envío para consultar su estado.
6. Pulsar **Desactivar** al terminar. Para probar la cancelación antes del envío, programar otro aviso y desactivarlo inmediatamente. Comprobar que el servidor confirma la cancelación y que el teléfono no recibe ese segundo aviso.

El caso queda pendiente hasta recibir evidencia del teléfono. El botón de aviso local y los avisos internos de una reserva se validan por separado.

### Aviso vinculado a una reserva de prueba

1. Abrir la versión privada desde el icono. Comprobar que aparece **Avisarme al reservar o cancelar**. Si aparece una suscripción anterior al iniciar la prueba, pulsar **Desactivar** y volver a activar la opción.
2. Seleccionar **Cuenta → Probar como cliente**. Pulsar **Avisarme al reservar o cancelar** una vez. Esperar **Prueba activa**. El botón **Programar aviso en 30 s** corresponde al ensayo independiente.
3. En los tres minutos siguientes, reservar un turno disponible en **FILO Laboratorio** con ese perfil. Tras ver la confirmación, cerrar el cuadro. Cuando aparezca **Aviso programado**, salir sin cerrar sesión y bloquear el teléfono durante un minuto.
4. Registrar si se recibió **Aviso remoto de prueba** con la pantalla bloqueada y si al tocarlo se abrió FILO Lab. Si falla, conservar el mensaje de estado. Verificar la cita en **Mis citas** antes de repetir cualquier operación.
5. Para probar la cancelación, activar de nuevo **Avisarme al reservar o cancelar**. En **Mis citas**, cancelar solo la cita ficticia del paso 3. Repetir la comprobación del aviso y al terminar pulsar **Desactivar**.

Cada activación cubre una única operación realizada en esa misma sesión. El servidor privado comprueba el aviso interno con los permisos del perfil que hizo el cambio. Una acción desde otro teléfono no activa esta prueba. La entrega del despachador alojado se evalúa por separado.

### Cambio de perfil con envío pendiente en FILO Lab

1. Usar la instalación privada con **Prueba de aviso remoto · v2**. En **Cuenta**, seleccionar **Probar como cliente** y cerrar el panel.
2. Pulsar **Programar aviso en 30 s**. Si se indica que hay una suscripción anterior, pulsar **Desactivar** y volver a programar. Una vez programado el aviso, entrar de inmediato en **Cuenta** y cerrar sesión antes de que pasen 30 segundos. No pulsar **Desactivar** durante ese intervalo.
3. Elegir **Probar como propietario**. Sin activar otro aviso, bloquear el teléfono un minuto. Comprobar que no aparece un aviso nuevo del cliente y que la cuenta activa es la del propietario al volver a FILO Lab. Cerrar sesión.
4. Contrastar con el registro del laboratorio. Debe pasar de `pending` a `cancelled` antes del envío. Si el envío ya empezó, el ensayo es inconcluso. Registrar por separado la prueba de un evento nuevo para la cuenta anterior desde otro dispositivo.

### Pruebas de avisos en Android

1. Con un Android autorizado por el titular, abrir el enlace privado en Chrome. Instalar **FILO Lab**, abrir el icono y comprobar el rótulo de datos ficticios. Si la sesión caducó, solicitar una sesión nueva. Evitar pruebas con cuentas reales.
2. Seguir los pasos de [aviso vinculado](#aviso-vinculado-a-una-reserva-de-prueba) para una reserva nueva. Registrar si se pidió permiso, si llegó un único aviso con la pantalla bloqueada y si al tocarlo se abrió FILO Lab. Verificar la cita en **Mis citas**.
3. Si la cita sigue activa en esa sesión, continuar aquí. Pulsar **Avisarme al reservar o cancelar** y esperar **Prueba activa**. Desde **Mis citas**, cancelar esa misma cita ficticia. Al ver **Aviso programado**, bloquear la pantalla un minuto. Registrar por separado la recepción y la apertura.
   Si falta el aviso, abrir FILO Lab desde el icono sin descartar notificaciones. Con **Prueba de aviso remoto · v2**, consultar el texto bajo **Desactivar** y el panel de notificaciones. La aceptación del proveedor no acredita que se haya mostrado. No crear más citas para diagnosticar un envío.
4. Para probar la cancelación de un envío pendiente, programar un aviso de 30 segundos y pulsar **Desactivar** antes de que empiece el envío. Confirmar el mensaje de cancelación y observar durante un minuto. Si ya estaba enviándose, el resultado queda indeterminado. Comprobar por separado la baja efectiva y el cambio de usuario.
5. Para comprobar la reactivación, esperar a que termine el minuto de observación y pulsar **Programar aviso en 30 s** una sola vez. Dejarlo activo, bloquear el teléfono durante un minuto y comprobar si llega exactamente un aviso. Tocarlo y registrar si abre FILO Lab.
6. Anotar solo versión de Android y Chrome, estado de la pantalla y resultado por caso. No compartir la suscripción, datos de la cuenta ni identificadores del teléfono.

## Matriz de ejecución

| Caso | Resultado exigido | iPhone | Android |
| --- | --- | --- | --- |
| Instalación de FILO Lab | Instalar la aplicación de prueba | Pendiente de confirmación explícita | Superada según el titular |
| Instalación limpia | Icono reconocible, arranque independiente y ruta correcta | Apertura desde el icono confirmada en v26. Sin constancia de instalación desde cero | Pendiente de comprobar icono, modo y ruta |
| Actualización | Tras abrir en línea y volver a entrar se usa la nueva versión sin borrar datos del dispositivo | Apertura desde el icono confirmada en v26, v27 y v39. El titular confirmó la v40 en Cuenta. Pendiente cotejar una preferencia entre versiones | Pendiente |
| Accesibilidad | Texto ampliado, teclado, rotación y lector de pantalla permiten buscar, reservar y cerrar diálogos | v40 superó la prueba de teclado y rotación del buscador. En v41 el usuario confirmó lectura, desplazamiento y cierre del perfil con texto ampliado. En v42 confirmó apertura, lectura y cierre del perfil con VoiceOver. El usuario reportó éxito en el ensayo de reserva con VoiceOver en FILO Lab. Se verificó una reserva confirmada | Pendiente |
| Pérdida de señal | Arranque previamente instalado en modo avión muestra aviso, sin falsas confirmaciones | Superada en v26. Al reconectar volvió el catálogo sin recargar | Pendiente |
| Modo avión antes de confirmar | Al reconectar se conserva la fecha y se pide volver a elegir hora | Superada en FILO Lab v44. El usuario pulsó «Confirmar reserva» y después hizo otra reserva intencional. El recuento final fue de dos citas confirmadas. | Pendiente |
| Cambio directo de Wi-Fi a datos | Se recuperan el catálogo y los horarios y se vuelve a elegir hora | Pendiente | Pendiente |
| Corte durante la confirmación | En FILO Lab se conserva el turno enviado. Si se pierde la respuesta, la verificación consulta la cita sin reenviarla. Cotejar Mis citas y la agenda del propietario | Superada en v46. El usuario vio la cita una sola vez en Mis citas. Corte registrado y misma cita confirmada en las consultas del cliente y el propietario. | Pendiente |
| Acceso al perfil ficticio de FILO Lab | Entrar en Cuenta tras recuperar el acceso al laboratorio | Superada en v44. Se pudo abrir la reserva tras recuperar el portal. | Superada según el titular |
| Cuenta | Confirmación, recuperación y vuelta desde correo funcionan en navegador y PWA según la sesión abierta | Pendiente | Pendiente |
| Reserva | Solo un cliente obtiene el mismo turno. Importe en USD de referencia, pago en Bs. en el local | Pendiente | Pendiente |
| Agenda | Bloquear una pausa excluye solapamientos. Cancelar desde cada rol libera el turno y avisa al destinatario | Pendiente | Pendiente |
| Permisos | Rechazar push permite seguir reservando. Activar requiere pulsación y permiso explícito | Pendiente | Pendiente |
| Aviso remoto de FILO Lab | Recibir el aviso independiente de 30 segundos y abrir FILO al tocarlo | Superada al repetir | Superada al reactivar. Un solo aviso y apertura confirmados |
| Creación en FILO Lab | Reservar, recibir el aviso vinculado y abrir FILO al tocarlo | Superada según el titular | Superada según el titular |
| Cancelación en FILO Lab | Cancelar la cita ficticia y recibir el aviso con la pantalla bloqueada | Superada según el titular | Superada según el titular tras corregir la reactivación |
| Detener un aviso pendiente en FILO Lab | Desactivar antes del envío, confirmar la cancelación y comprobar que el teléfono no recibe el aviso | Superada en el módulo aislado. Una cancelación confirmada por el servidor | Superada en el módulo aislado. Dos cancelaciones confirmadas por el servidor |
| Entrega de reservas desde el servicio alojado | Probar en primer plano, segundo plano y con pantalla bloqueada. Tocar el aviso enfoca o abre FILO | Pendiente | Pendiente |
| Separación de Mis citas en FILO Lab | Comparar las tres reservas nuevas de dos clientes para el mismo día | Superada. A vio sus dos reservas y ninguna de B | Superada. B vio su reserva y ninguna de A |
| Campana en FILO Lab | Cada perfil ve únicamente sus confirmaciones del día de prueba | Superada. A vio dos confirmaciones propias | Superada. B vio una confirmación propia |
| Lectura por perfil en FILO Lab | Marcar la confirmación de B como leída y actualizar la campana de A | Superada. Los dos avisos de A siguieron como «Nuevo» | Superada. El aviso de B cambió a «Leído» |
| Privacidad en pantalla bloqueada | Revisar el contenido visible en la vista previa del aviso | Pendiente | Pendiente |
| Cambio de perfil en FILO Lab | Cerrar la sesión del cliente antes del envío y comprobar que el propietario no recibe el aviso pendiente | Superada según el titular. Cancelación registrada | Superada según el titular. Segunda cancelación registrada |
| Avisos nuevos tras cambiar de cliente en FILO Lab | Pasar de A a B en el teléfono compartido. Comprobar que solo el otro reciba el aviso de A y que el compartido reciba el de B | Superada como teléfono compartido. Solo recibió el aviso de B y abrió FILO al tocarlo | Superada como teléfono compartido. No recibió el aviso de A y el titular confirmó el control de B |
| Privacidad después de la baja | Desactivar, reactivar y cerrar sesión. Un evento nuevo del usuario anterior no llega al siguiente usuario | Pendiente | Pendiente |

### Instalación y notificaciones

- En iPhone con iOS 16.4 o posterior, abrir en Safari, compartir, añadir a pantalla de inicio y abrir desde el icono antes de pedir avisos. Revisar Ajustes de notificaciones y modos de concentración.
- En Android, abrir en Chrome, instalar desde el menú o el botón de FILO cuando aparezca. Comprobar permisos del sitio, de la aplicación y del sistema, además del ahorro de batería.
- Tras denegar el permiso, verificar la recuperación desde Ajustes. Probar también una desconexión justo al confirmar. Antes de reintentar, consultar Mis citas y cotejar con la agenda. Nunca confirmar basándose solo en el mensaje local.

### Accesibilidad y actualización en una sola sesión

1. Abrir FILO desde el icono con Internet. En Cuenta, desplegar «Instalación y uso sin conexión». Anotar la versión y si sigue abierta desde el icono. Para la recuperación táctil se necesita v34 o posterior. No reinstalar ni borrar datos para medir una actualización.
2. Como invitado, ampliar el texto desde los ajustes de accesibilidad. En Inicio, tocar el campo de búsqueda y escribir parte del nombre de una barbería visible. Con el teclado abierto, comprobar que se lee el texto, girar el teléfono y volver a vertical. Cerrar el teclado, abrir «Ver perfil» y comprobar que se puede volver a Inicio.
3. Si se usa VoiceOver o TalkBack, comprobar que el lector anuncia el nombre del diálogo y permite alcanzar «Cerrar». Verificar el foco al volver al listado. Restablecer la configuración original. Registrar cualquier campo cortado o botón inaccesible indicando pantalla y orientación.
4. Abrir el enlace privado de FILO Lab en el navegador. Si aparece «401 Sign in required» en el visor de iPhone, tocar la brújula para abrir Safari e iniciar sesión en el portal con la cuenta autorizada. En Cuenta debe aparecer «Probar como cliente». Si aparece el formulario de correo y contraseña de FILO, salir y comprobar el enlace.
5. Reservar únicamente en el laboratorio con perfiles ficticios. Con texto ampliado y lector activo, comprobar la selección de servicio, barbero, fecha y hora. Confirmar una sola vez. Si no hay laboratorio disponible, dejar pendiente esta parte aunque la comprobación como invitado haya pasado.

Anotar por separado la versión, la orientación y el resultado del teclado, del lector y de la reserva. Una prueba de navegador automatizada no sustituye estas comprobaciones.

### Recuperación desde el correo

Agrupar esta comprobación con la de cuenta. Usar un buzón y una cuenta de pruebas autorizados en un entorno aislado. Pedir el enlace, abrirlo desde el correo y anotar si vuelve al navegador o a la aplicación instalada. Verificar que se muestra el formulario y que desaparece el fragmento de la dirección. No registrar la dirección, la clave ni capturas del mensaje.

Completar el cambio, salir y entrar con la nueva contraseña. El enlace usado debe quedar invalidado. Solo comprobar el otro contexto si tiene una sesión independiente. Los ensayos automáticos ya cubren el cambio de usuario durante la verificación y la reapertura tardía del formulario.

### Teléfono compartido y red inestable

En una sesión de pruebas con autocompletado desactivado, escribir valores ficticios en **Mi cuenta**. Cerrar con la cruz y luego probar con el gesto Atrás donde esté disponible. Al reabrir la pantalla, verificar que ambos campos estén vacíos. Comprobar también que la contraseña desaparezca al solicitar recuperación y al abandonar el formulario de contraseña nueva. Esta prueba requiere un entorno aislado con correo de prueba. El modo de perfiles de FILO Lab oculta los campos de acceso.

1. Como invitado, abrir Notificaciones. Comprobar que la activación esté deshabilitada y el sistema no solicite permiso.
2. Con la primera cuenta de prueba, pulsar Activar. Denegar el permiso, verificar que se pueda seguir reservando y reponer el permiso desde ajustes. Activar de nuevo y repetir la operación. Una reserva debe producir un único aviso en ese teléfono.
3. Interrumpir la red al desactivar. Si el sistema confirma la baja local pero falla el servidor, comprobar que el mensaje indique ambas cosas. Si tampoco se confirma la baja local, revocar el permiso desde ajustes antes de prestar el teléfono.
4. Volver a conectar y repetir con cierre explícito y con cierre desde otra pestaña del mismo navegador. Para comprobar un aviso creado después de salir, seguir el protocolo siguiente.

### Evento nuevo tras cambiar de cuenta

Cada pulsación aceptada consume una de las seis activaciones compartidas, aunque después se cancele o caduque. Si se agotan, se puede seguir reservando y consultar **Mis citas**. Para continuar con avisos hace falta iniciar otro laboratorio. No repetir una reserva para intentar recibir su aviso.

Usar dos teléfonos del titular y el [modo privado de dos clientes](../tests/lab/README.md#dos-clientes-en-dos-teléfonos). Abrir la aplicación instalada con conexión y comprobar el encabezado **Dos teléfonos · Clientes A y B**. Si aparece una suscripción anterior, pulsar **Desactivar** antes de activar el nuevo ensayo. En este modo, activar significa pulsar **Avisarme al reservar o cancelar** y esperar **Prueba activa**.

1. Activar avisos de la cuenta ficticia A en ambos teléfonos. En el teléfono compartido, cerrar la sesión de A, entrar con la cuenta ficticia B y activar sus avisos. Mantener la cuenta A en el segundo teléfono.
2. Con el teléfono compartido bloqueado, crear desde el segundo una reserva de A en una barbería ajena a B. Usar dos clientes distintos para que B tampoco sea destinatario como propietario.
3. Verificar la confirmación en la campana de A y la recepción del aviso en el segundo teléfono. Revisar que el aviso de A no aparezca en el teléfono compartido ni en la campana de B. Sin cerrar la sesión de A, esperar al menos 30 segundos desde la confirmación y reservar otro turno con B. Comprobar un solo aviso en B y ninguno nuevo en A. Cada activación dura tres minutos. Si caduca antes de reservar, volver a activarla.
4. Si falla la entrega de control a A o a B, registrar el resultado como inconcluso. Si B recibe información de A, detener el piloto y documentar el incidente sin datos personales.
5. Desactivar y cerrar ambas sesiones. Para comprobar el otro sistema como teléfono compartido, invertir los papeles en un segundo ensayo. Antes de empezar, comprobar que queden al menos tres activaciones. Si quedan menos, iniciar el ensayo en una nueva sesión del laboratorio. Registrar por separado la prueba del despachador alojado, que requiere un entorno de pruebas independiente.

### Privacidad durante el próximo envío autorizado

Aprovechar un aviso pendiente de la prueba de entrega. Con la vista previa habilitada, comprobar que no aparecen nombre, contacto, local, servicio, fecha, hora, importe ni identificadores. Si el sistema oculta la vista previa, registrar el resultado como no observable. No pedir capturas con datos personales.

Dejar un aviso visible sin tocarlo durante el ensayo de baja. Tras desactivar o salir, comprobar si desaparece del panel del sistema y si el aviso interno conserva su estado al volver a entrar. Registrar por separado los casos en que el navegador no permita retirar avisos. La entrega de eventos posteriores a la baja se comprueba aparte.

## Evidencia y decisión

Por cada caso anotar fecha, SHA, dispositivo, versión, red, rol, pasos, resultado esperado, resultado observado y gravedad. Guardar evidencias privadas sin nombres, teléfonos, códigos de acceso, enlaces de recuperación, claves ni identificadores de suscripción. En el repositorio registrar únicamente el resumen anonimizado.

Detener el piloto ante datos ajenos, doble reserva, pérdida de citas, cobros indebidos o entrega al destinatario equivocado. Si falla la entrega, distinguir primero entre aviso interno, permiso, suscripción, envío y presentación por el sistema operativo. Repetir el caso afectado y sus dependencias tras la corrección.

## FILO v73 · Apertura de avisos en prueba local

**Android.** En la v72 el titular informó que los avisos llegaron al permitir batería sin restricciones. Es una correlación. No hay evidencia que confirme la causa ni el instante exacto de entrega al sistema. El despachador existente usa Web Push, TTL de 3600 segundos y no especifica urgencia. El valor predeterminado es normal. El TTL limita cuánto se conserva el mensaje, no fija la latencia.

Sin pedir ajustes al usuario, evaluar en laboratorio la cabecera Web Push Urgency de valor high para confirmaciones, reservas nuevas y cancelaciones visibles y urgentes. Conservar prioridad normal para mensajes no urgentes. Comparar con la prioridad normal en el mismo teléfono, batería predeterminada y pantalla bloqueada. Separar tiempos de generación, aceptación por el proveedor y aparición. El ciclo de despacho por minuto añade espera antes de la entrega. Ninguna prioridad garantiza entrega inmediata en todos los dispositivos. Se mantienen el historial y su actualización al volver como respaldo. No se cambiaron el despachador, los horarios ni la configuración del teléfono.

Referencias: [RFC 8030, sección 5.3](https://www.rfc-editor.org/rfc/rfc8030#section-5.3) y [reposo de Android](https://developer.android.com/training/monitoring-device-state/doze-standby).

**Navegación.** La v72 abría la raíz o enfocaba la ventana sin indicar qué aviso se había pulsado. Se reutiliza la etiqueta opaca de agrupación. En apertura en frío viaja en un fragmento local que se retira al iniciar. En una ventana existente se recibe del trabajador que la controla. No se incluyen datos de la cita, tokens ni enlaces suministrados por el emisor. El detalle se consulta en línea con la sesión verificada, el destinatario y RLS. Se valida la relación del cliente o el rol y la titularidad actual. Si falta permiso, no se muestra la reserva. Los avisos de suscripción sin cita conducen al historial. Abrir el detalle no marca el aviso como leído.

**Comprobación física pendiente tras autorización de despliegue.** Probar con cliente y propietario de prueba, con FILO abierta, en segundo plano y cerrada normalmente. Distinguir dos citas y tocar la notificación más antigua. Verificar la cita y su estado actual, también tras cancelarla. El recordatorio de cita corresponde al cliente. Comprobar texto genérico en bloqueo y rechazo con otra cuenta. No compartir capturas de datos privados ni enlaces.

### v74 en prueba · Apertura de avisos en iPhone

En v73 se confirmó físicamente la recepción y apertura de confirmaciones y cancelaciones en Android con batería optimizada. En iPhone llegaban ambas, pero al tocarlas se abría Inicio.

[WebKit 252544](https://bugs.webkit.org/show_bug.cgi?id=252544) documenta un antecedente de ventanas de la pantalla de inicio todavía inactivas durante notificationclick. No se ha confirmado la causa exacta en el dispositivo. En v73 el envío dependía de focus() y de un único mensaje. El fragmento se leía una sola vez y el mensaje podía adelantarse a la sesión.

La v74 recupera la etiqueta opaca desde data o tag. Si la ventana aún no escucha, reintenta la entrega local durante unos segundos hasta recibir confirmación. El fragmento y el mensaje comparten un identificador aleatorio por toque. La aplicación espera visibilidad y sesión antes de consultar el aviso. Descarta destinos pendientes al salir o cambiar de cuenta. No se reenvía el push.

Prueba física pendiente con la PWA instalada y actualizada en iPhone. Tocar confirmación y cancelación con FILO abierta, en segundo plano y cerrada. Verificar que se abre una sola vez la cita correcta, con estado actualizado. Repetir con Android optimizado como control.

**Pendiente de validación física en iPhone.** WebKit bloqueó la recarga sin conexión emulada tanto en FILO como en la página de control. Comprobar la reapertura desde el icono sin red tras cargar la v74.
