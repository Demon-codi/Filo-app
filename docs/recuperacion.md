# FILO · Recuperación en Supabase Free

**Preparación local.** Sin programación automática, exportación real ni destino externo. El responsable debe autorizar previamente cada alcance, custodio, ubicación y plazo. No usar producción como destino.

## Alcance y frecuencia

[Supabase recomienda exportaciones periódicas en Free](https://supabase.com/docs/guides/platform/backups). El [CLI db dump](https://supabase.com/docs/reference/cli/supabase-db-dump) omite esquemas gestionados por defecto. Para incluir Auth usamos pg_dump directo con esquemas explícitos. [Migración oficial](https://supabase.com/docs/guides/platform/migrating-within-supabase). La base contiene metadatos, los bytes se obtienen mediante la API de Storage.

- Propuesta sin servicios de pago, con recursos propios. Respaldo diario y antes de migraciones. Conservar 7 diarios y 4 semanales. Rotar únicamente tras verificar el siguiente, respetando bajas y plazos legales. Ensayo mensual y tras cambios de esquema. Objetivo de pérdida máxima de 24 h si las copias diarias funcionan. Sin PITR. Medir duración y acordar tiempo de recuperación antes del piloto.
- Linux aislado, usuario sin privilegios, Python 3.11+, PostgreSQL 17 compatible con origen, contrib, age, findmnt. /dev/shm debe ser tmpfs privado por permisos, con RAM suficiente para archivos, volcado, paquete y clúster. Desactivar swap y volcados de memoria o usar cifrado. Sin trazas SQL, historial de secretos, sincronización ni envíos salientes en restauración.
- Usar directorio propio 0700 fuera de Git y del servidor web. Generar identidad age con permisos 0600 en medio privado separado. Custodiar la clave fuera del equipo de respaldo y verificar el destinatario público. Guardar la huella SHA256 emitida en un registro privado independiente e íntegro. age cifra pero cualquier persona con la clave pública puede producir otro paquete. Restaurar solo fuentes confiables, pues SQL puede ejecutar código.

## Respaldo tras autorización expresa

1. Confirmar cuota gratuita de transferencia, RAM, permisos completos, TLS y ventana sin escrituras, incluidos Auth, tareas y Storage. Sin ventana consistente, aplazar. En conexión directa configurar PGHOST del proyecto FILO, PGDATABASE y PGUSER postgres, PGPORT 5432, PGSSLROOTCERT y PGPASSFILE privado 0600. Se exige verify-full y conexión directa, sin pooler. Si falta IPv6, certificado o permisos, detenerse. No contratar extras.
2. Preparar fuera del repositorio un archivo 0600 con JWT service_role para leer objetos privados. Nunca copiar su contenido a argumentos, logs o navegador. Usar exclusivamente en el equipo autorizado. Desde la raíz, con variables que contengan rutas y destinatario público, ejecutar una vez autorizado

       python3 ops/backup.py "$DESTINO/nueva.age" "$DESTINATARIO" --authorized --key-file "$RUTA_JWT"

3. Verificar salida correcta, fecha, tamaño, huella y restauración. Nunca conservar un fallo como copia válida. Registrar solo resultados agregados. No subir copias a GitHub. La segunda ubicación privada independiente requiere aprobación previa.

Incluye public, filo_private, auth y storage con datos, DDL, políticas, funciones y permisos dentro de esos esquemas. Guarda objetos numerados, ruta original, bucket, metadatos, tamaño y SHA256 en el paquete. Compara inventario antes y después. No garantiza atomicidad entre servicios. No incluye configuración del panel, claves OAuth, secretos externos, funciones Edge, cron externo, membresías globales, extensiones adicionales ni objetos grandes de PostgreSQL. Los datos Auth y sesiones son sensibles incluso cifrados.

## Recuperación aislada

En equipo desechable sin red, ejecutar con la huella de confianza, nunca calculada solo desde la copia recibida

    python3 ops/restore.py "$ARCHIVO" "$RUTA_IDENTIDAD" "$HUELLA"

Crea su propio clúster vacío sin TCP y con socket privado. No acepta conexión de destino. Valida huellas, importa en transacción y compara inventario. Devuelve un directorio temporal con pg detenido, manifest.json y objects/0, objects/1… en el orden de files. Para inspección local usar pg_ctl -D "$DIR/pg" -w start y psql -X -h "$DIR" -U postgres -d postgres. Detener con pg_ctl -D "$DIR/pg" -w stop. Destruir el entorno temporal tras la revisión. Nunca servir este directorio.

Los roles se recrean NOLOGIN salvo el administrador local. Revisar propietarios, permisos predeterminados de public, extensiones y versiones de Auth/Storage. Solo se prepara btree_gist. Dependencias gestionadas ausentes pueden impedir la importación. No equivale a recuperar un proyecto Supabase operativo. Para una migración alojada separada y autorizada, reconciliar bajas posteriores, invalidar sesiones, revisar MFA y OAuth, desactivar colas, recrear buckets y subir bytes por API según manifiesto sin sobrescribir objetos ni insertar metadatos duplicados. Verificar políticas, propietarios, hashes y aislamiento entre locales según [operación](operacion.md). No hay escritura remota de restauración.

## Evidencia

Reutilizar el [ensayo anterior](../tests/lab/README.md#ensayo-de-restauración) de esquema y filas. Para el paquete nuevo ejecutar bash tests/lab/recovery.sh. Ensayo sintético con PostgreSQL 17 y age, dos usuarios, identidad, aislamiento por RLS y fotografía local. Verifica rechazo de huella y clave incorrectas y de archivo faltante. No prueba red, cuotas, API alojada, inicio de sesión ni reimportación en Supabase.
