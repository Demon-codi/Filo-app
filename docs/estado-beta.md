# FILO · Preparación del piloto en Maturín

**Decisión actual — mantener el piloto cerrado a datos reales.** La versión pública es una candidata técnica. La apertura requiere resolver los bloqueantes y registrar la decisión del responsable.

## Registro de avance

| Cambio | Evidencia | Alcance |
| --- | --- | --- |
| [PR 1](https://github.com/Demon-codi/Filo-app/pull/1) · 913585e | Integrada | Suspensión, reactivación, fechas en Caracas y recurso de instalación |
| [PR 2](https://github.com/Demon-codi/Filo-app/pull/2) · 1e5af7b | Integrada | Acceso por rol, recuperación, segundo factor, renovaciones y caché |
| [PR 3](https://github.com/Demon-codi/Filo-app/pull/3) · 1793264 | Integrada | Laboratorio Docker con esquema sin filas, fuera de Git |
| [PR 4](https://github.com/Demon-codi/Filo-app/pull/4) · 952cd3d | [Calidad](https://github.com/Demon-codi/Filo-app/actions/runs/49379088103) y [navegadores](https://github.com/Demon-codi/Filo-app/actions/runs/49379088019) en main | Agenda, privacidad al salir, reconexión, instalación, dependencias y SDK en laboratorio |

### Evidencia técnica del 14 de diciembre de 2026

- Chromium y WebKit completaron los recorridos con interfaz móvil y servicios simulados. Se verificó el catálogo sin desbordamiento en 320, 390, 768 y 1280 píxeles. Búsquedas y acciones del catálogo alcanzan 44 píxeles de alto como mínimo. Las fuentes se sirven desde el mismo origen.
- La [publicación de 952cd3d](https://github.com/Demon-codi/Filo-app/actions/runs/49379086292) devolvió los doce recursos esperados con HTTP 200 y contenido idéntico al repositorio. En el sitio publicado, ambos motores cargaron el catálogo público y exigieron acceso para las vistas privadas.
- Chromium actualizó la PWA v14 a v15 en un servidor de prueba, conservó la caché ajena y abrió sin red con once recursos locales. La prueba bloqueó recursos externos. La caché de una URL de recuperación se comprobó con un código ficticio.
- Cinco cuentas ficticias confirmaron el correo en un buzón local. Se probó recuperación, aprobación con MFA, prueba de 30 días, horarios y descansos, una sola reserva concurrente válida, cancelación por ambos roles, suspensión, reactivación, aislamiento de avisos y renovación única en VES.
- Con dos barberías y horarios coincidentes se comprobó la separación de agendas, datos de estadísticas y suscripciones. Suspender un establecimiento conservó la disponibilidad del otro.
- El SDK del navegador pasó las comprobaciones de sesión, permisos y agendas con Auth y PostgREST locales. La auditoría de npm del conjunto de versiones evaluado tras actualizar las dependencias no devolvió avisos. Revisar nuevamente al cambiar versiones.

### Integración de la interfaz y la base de pruebas · c97bc57

Se ejecutó el recorrido completo del [laboratorio](../tests/lab/README.md) con cinco cuentas en Chromium y WebKit. En ambos motores un cliente reservó, el propietario filtró la agenda y canceló, el cliente leyó el aviso tras volver a entrar y el administrador descartó el segundo factor sin abrir el panel privado. La verificación correcta del código TOTP y las operaciones administrativas se probaron por HTTP local. Estas pruebas requieren el esquema privado y se ejecutan aparte de GitHub Actions.

## Lista para autorizar el piloto

### Bloqueantes antes de invitar a personas reales

- [ ] **Seguridad.** Resolver la protección frente a contraseñas filtradas dentro de las restricciones aprobadas y verificar el rechazo en el servidor. Confirmar MFA para todos los administradores, límites de acceso y recuperación. Registrar la revisión de permisos en privado.
- [ ] **Datos.** Verificar permisos de imágenes en almacenamiento para dos establecimientos. Confirmar copias disponibles y recuperación en entorno aislado.
- [ ] **Dispositivos.** Completar la [matriz física](dispositivos.md) y registrar evidencias de instalación, actualización, conexión intermitente, permisos y baja de avisos.
- [ ] **Servicios externos.** Probar enlaces de correo en buzones autorizados, recordatorios programados y entrega push real. Verificar que la fuente de cambio y la fecha coinciden con la referencia aprobada, incluida la alternativa si falta una tasa reciente.
- [ ] **Legal.** Obtener revisión venezolana de los [borradores](legal-draft.md). Definir responsable, RIF cuando aplique, contacto, tratamiento de menores, transferencias, uso de fotografías, plazos y gestión de solicitudes de acceso, rectificación, eliminación y reclamación.
- [ ] **Comercial.** Aprobar importe mensual, impuestos, comprobantes, devoluciones y soporte tras los 30 días. Confirmar por escrito la gratuidad del cliente y el pago en la barbería sin comisión.
- [ ] **Operación.** Designar responsable de incidencias, acordar participantes voluntarios y canal privado de soporte. Ensayar la [reversión](operacion.md). Confirmar SHA final, CI, despliegue y ausencia de fallos críticos o altos abiertos.

### Seguimiento de rendimiento

- [ ] Medir la primera carga y la reapertura con red móvil real en Maturín. Registrar dispositivo, red, tamaño transferido y tiempo hasta catálogo utilizable.
- [ ] Revisar los planes de consulta y las políticas de acceso con carga sintética representativa. Preservar la autorización por fila y comparar los resultados antes de proponer cambios.

## Reanudación

Consultar el último SHA de main, las PR abiertas y los resultados de CI. Ejecutar primero los casos pendientes o afectados por cambios. Registrar fecha, SHA, entorno, evidencia, resultado y siguiente acción. No trasladar registros de personas, claves, archivos del laboratorio ni resultados privados a Git.

### Continuación del 14 de diciembre · Autenticación y recuperación de datos

- El ensayo local de copia y restauración reprodujo en una segunda base las filas sintéticas y las políticas. Queda confirmar el mecanismo de recuperación contratado para la plataforma alojada y los archivos de Storage.
- El registro en Auth local admitió 72 bytes de contraseña y rechazó 74 con caracteres acentuados. Chromium y WebKit comprobaron los mensajes en registro y recuperación. El inicio de sesión conserva el tratamiento de las credenciales existentes.
- Chromium actualizó la PWA de v15 a v16 y abrió la aplicación sin red. Se conservaron los once recursos locales y la caché de otra aplicación.
- La validación de longitud no comprueba filtraciones. Para resolver este requisito se necesita un control de servidor que cubra tanto el alta como el cambio de contraseña. Consultar [protección de contraseñas](https://supabase.com/docs/guides/auth/password-security) y [extensiones de Auth](https://supabase.com/docs/guides/auth/auth-hooks) antes de decidir. No enviar contraseñas a servicios externos ni registrar sus valores.
