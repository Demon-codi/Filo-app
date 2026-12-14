# Pruebas físicas de FILO

Estado inicial pendiente en ambas plataformas. La emulación en CI no acredita instalación ni entrega push. Usar teléfonos de prueba, cuentas sintéticas separadas y autorización de sus titulares.

## Preparación

1. Registrar el SHA que se va a probar, modelo, sistema, navegador y red. Usar hora automática y verificar la zona de Caracas. Repetir el horario de una cita con un teléfono en otra zona.
2. En la web pública limitarse a instalación, navegación de invitado y apertura sin red. Para cuentas, correos y avisos hace falta un origen HTTPS de pruebas con configuración independiente de Auth, API, almacenamiento y entrega push. Verificar el destino antes de introducir datos. Servir el repositorio sin adaptar su configuración conecta con producción.
3. El laboratorio Docker no publica puertos y su correo es interno. No abrir su base ni reenviar puertos. Si falta el entorno HTTPS aislado, registrar los casos afectados como bloqueados.
4. Usar dos teléfonos o perfiles aislados para cliente y propietario. Mantener la administración en otra sesión con MFA. Evitar contactos, ubicaciones, fotos y pagos reales.

## Matriz de ejecución

| Caso | Resultado exigido | iPhone | Android |
| --- | --- | --- | --- |
| Instalación limpia | Icono reconocible, arranque independiente y ruta correcta | Pendiente | Pendiente |
| Actualización | Tras abrir en línea y volver a entrar se usa la nueva versión sin borrar datos del dispositivo | Pendiente | Pendiente |
| Accesibilidad | Texto ampliado, teclado, rotación y lector de pantalla permiten buscar, reservar y cerrar diálogos | Pendiente | Pendiente |
| Pérdida de señal | Arranque previamente instalado en modo avión muestra aviso, sin falsas confirmaciones | Pendiente | Pendiente |
| Reconexión | Cambiar de Wi-Fi a datos recupera catálogo y horarios, obliga a elegir hora y no reenvía la cita | Pendiente | Pendiente |
| Cuenta | Confirmación, recuperación y vuelta desde correo funcionan en navegador y PWA según la sesión abierta | Pendiente | Pendiente |
| Reserva | Solo un cliente obtiene el mismo turno. Importe en USD de referencia, pago en Bs. en el local | Pendiente | Pendiente |
| Agenda | Bloquear una pausa excluye solapamientos. Cancelar desde cada rol libera el turno y avisa al destinatario | Pendiente | Pendiente |
| Permisos | Rechazar push permite seguir reservando. Activar requiere pulsación y permiso explícito | Pendiente | Pendiente |
| Entrega | Probar en primer plano, segundo plano y con pantalla bloqueada. Tocar el aviso enfoca o abre FILO | Pendiente | Pendiente |
| Privacidad | Revisar vista previa bloqueada. Leer un aviso afecta solo al destinatario correcto | Pendiente | Pendiente |
| Baja | Desactivar, reactivar y cerrar sesión. Un evento nuevo del usuario anterior no llega al siguiente usuario | Pendiente | Pendiente |

### Instalación y notificaciones

- En iPhone con iOS 16.4 o posterior, abrir en Safari, compartir, añadir a pantalla de inicio y abrir desde el icono antes de pedir avisos. Revisar Ajustes de notificaciones y modos de concentración.
- En Android, abrir en Chrome, instalar desde el menú o el botón de FILO cuando aparezca. Comprobar permisos del sitio, de la aplicación y del sistema, además del ahorro de batería.
- Tras denegar el permiso, verificar la recuperación desde Ajustes. Probar también una desconexión justo al confirmar. Antes de reintentar, consultar Mis citas y cotejar con la agenda. Nunca confirmar basándose solo en el mensaje local.

## Evidencia y decisión

Por cada caso anotar fecha, SHA, dispositivo, versión, red, rol, pasos, resultado esperado, resultado observado y gravedad. Guardar evidencias privadas sin nombres, teléfonos, códigos de acceso, enlaces de recuperación, claves ni identificadores de suscripción. En el repositorio registrar únicamente el resumen anonimizado.

Detener el piloto ante datos ajenos, doble reserva, pérdida de citas, cobros indebidos o entrega al destinatario equivocado. Si falla la entrega, distinguir primero entre aviso interno, permiso, suscripción, envío y presentación por el sistema operativo. Repetir el caso afectado y sus dependencias tras la corrección.
