# Laboratorio de integración de FILO

Prueba los contratos de FILO contra PostgreSQL 17.12, Supabase Auth y PostgREST reales en Docker. Las imágenes se fijan por versión y digest. Los cinco usuarios, las credenciales, los correos y todas las transacciones se crean en una red interna desechable. No se publica ningún puerto ni se monta el directorio de trabajo en contenedores.

## Ejecución

Se necesitan Node.js 22, Docker local con Compose v2 y el archivo privado de esquema de FILO. Se probó en Linux x86-64. Desde la raíz del repositorio o del paquete privado, ejecuta

```sh
node tests/lab/run.mjs ./filo-lab-schema.sql
```

La primera ejecución descarga las imágenes. No requiere tokens, cuenta de Supabase, proyecto remoto ni claves de producción. El programa compara el SHA-256 del archivo con la versión revisada antes de crear contenedores. Cada ejecución usa un proyecto de Compose con nombre aleatorio, claves nuevas y una base temporal en memoria. Al finalizar, incluso si falla una aserción, se eliminan los contenedores, la red y los volúmenes de ese proyecto. Si el equipo se apaga abruptamente, comprueba el nombre del proyecto con `docker compose ls` antes de retirar exclusivamente los recursos huérfanos de esa ejecución.

El archivo privado se distribuye por separado a los responsables de FILO. Contiene definiciones de tablas, restricciones, funciones de negocio, disparadores, índices, permisos y políticas, sin filas ni secretos. Mantén el paquete fuera de carpetas públicas. Si cambia el esquema, genera una copia revisada y actualiza su huella junto con las pruebas que justifican el cambio. Nunca uses un volcado con registros ni restaures este archivo en un proyecto de Supabase existente.

## Aislamiento de las tablas internas

Después de cargar el esquema, [private-access.sql](private-access.sql) comprueba que las dos tablas internas tengan RLS activa y que los roles de visitante y de usuario autenticado carezcan de permisos de tabla o columna. El ensayo también verifica que esos roles no puedan omitir RLS ni hereden los derechos del propietario. La comprobación consulta el catálogo de PostgreSQL y se detiene si falta alguna de las cuatro combinaciones de rol y tabla.

## Qué se ejecuta

1. PostgreSQL inicializa roles limitados. Auth aplica sus migraciones. El proceso instala las funciones de contexto de sesión para PostgREST y carga el esquema de FILO.
2. Cinco cuentas ficticias se registran y confirman en un buzón SMTP en memoria. Una recupera su contraseña y entra con la nueva. Solo el proceso de preparación asigna el rol administrativo a la cuenta local reservada.
3. Los usuarios actúan por HTTP mediante sus sesiones. El administrador verifica un segundo factor TOTP antes de aprobar la solicitud de una barbería. El propietario configura barbero, servicio y horario. Se comprueban los 30 días de prueba y el catálogo público.
4. Dos clientes intentan reservar el mismo turno en paralelo. Se exige un único éxito y un conflicto de exclusión. Al repetir la solicitud del cliente que obtuvo el turno, se exige otro conflicto, una sola cita y un único aviso interno por destinatario. Se comprueban visibilidad de perfiles, citas, favoritas, suscripciones, avisos y pagos.
5. Se verifica que suspender conserva las citas e impide reservar, que reactivar devuelve la disponibilidad y que cancelar libera el turno. Repetir una referencia en bolívares debe conservar un pago y la misma vigencia.
6. En la ejecución estándar, una transacción comprueba la cola de una reserva con dos dispositivos del cliente, uno del propietario y dispositivos de control de otras cuentas. Dar de baja un dispositivo retira su envío pendiente. Cancelar dos veces la cita genera un aviso por destinatario activo. La transacción se revierte antes de las pruebas de recordatorios. Los mensajes permanecen dentro del laboratorio.

Los importes son datos ficticios y no definen tarifas comerciales. No se ejecutan tareas programadas, consultas al BCV, envíos externos, Edge Functions, notificaciones físicas ni pagos reales. El buzón interno verifica la generación y el consumo de enlaces, sin medir la entrega a proveedores públicos.

## Otras pruebas

GitHub Actions ejecuta por separado `node tests/static-checks.mjs` y `node tests/browser-smoke.mjs` en Chromium y WebKit. Esos recorridos usan un cliente simulado. El laboratorio requiere el archivo privado y se ejecuta aparte.

La prueba de horarios usa la hora de Caracas. Comprueba ambos extremos de la jornada, bloquea un descanso y exige que desaparezcan también los turnos que se solapan parcialmente. Al quitar el bloqueo se recuperan los horarios originales. Las pruebas también verifican la cancelación por el propietario y que leer un aviso no cambia el estado de lectura de otro destinatario.

## Comprobar el SDK del navegador

Para probar también la biblioteca real, descarga el archivo UMD fuera del repositorio y pásalo como segundo argumento. El laboratorio exige la huella SHA-384 revisada antes de iniciar Docker.

```sh
curl -fsS https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.50.0/dist/umd/supabase.js -o ../filo-sdk.js
node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js
```

Un adaptador local envía las rutas de Auth y REST a los contenedores correspondientes. El SDK se ejecuta en Node dentro de la red aislada y verifica inicio y cierre de sesión, rol, citas y requisito de MFA. El navegador, la persistencia del dispositivo y el envío externo requieren pruebas aparte.

## Recorrido completo en navegador

Desde la raíz del repositorio, instalar las dependencias del [README principal](../../README.md). Usar el esquema privado y el SDK verificado del paso anterior. Elegir el motor con `FILO_BROWSER`. Cada ejecución prepara cuentas y turnos nuevos.

```sh
FILO_BROWSER=chromium node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --browser
FILO_BROWSER=webkit node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --browser
```

Playwright sirve la interfaz desde memoria y sustituye la configuración del cliente por un origen reservado para pruebas. Bloquea el trabajador de servicio y toda salida a Internet de la página. El SDK y la interfaz se comunican con los contenedores por entrada y salida estándar de Docker, sin publicar puertos. Las respuestas de sesión no se escriben en los registros.

Al iniciar el recorrido, el navegador solicita la recuperación para una cuenta ficticia. El adaptador comprueba el destino configurado en la solicitud y la procesa con Auth y el correo internos. El buzón extrae el código de la plantilla local y comprueba la respuesta de verificación sin seguir redirecciones externas. Un segundo uso del mismo enlace debe recibir un rechazo explícito.

La prueba coloca en el origen simulado el fragmento devuelto por Auth. Comprueba que el SDK lo retira de la barra de direcciones, que se abre el formulario de FILO, que se puede cambiar la contraseña y que al salir e iniciar sesión de nuevo se accede a la misma cuenta. El intercambio es en memoria. No habilitar trazas ni imprimir el correo o el enlace. El ensayo de un cliente de correo real y el retorno a la PWA instalada requieren dispositivos y buzones autorizados.

El cliente reserva, el propietario filtra la agenda y cancela, el cliente vuelve a entrar y marca el aviso como leído. El administrador descarta el segundo factor y el panel permanece cerrado. Después de las pruebas de clientes, el laboratorio asigna temporalmente el rol administrativo a un segundo perfil ficticio sin factor. Se comprueba que el panel queda cerrado hasta vincular un autenticador desde Cuenta y obtener AAL2 con el SDK real. La clave y el código solo se usan en memoria. Se comprueba que cambiar de local descarta los borradores y que el historial del segundo local muestra la suspensión y la reactivación tras confirmar su nombre. El perfil recupera su rol de cliente antes de finalizar. El recorrido HTTP también comprueba que la base rechaza la aprobación de una solicitud sin AAL2. Este modo necesita la interfaz del repositorio completo.

En modo navegador, la prueba corta la respuesta HTTP 201 de PostgREST tras guardar una reserva ficticia. La interfaz debe recuperar la confirmación con una consulta y una sola escritura. El propietario cancela esa misma cita y el cliente lee el aviso interno.

Después, el cliente reserva otro turno. Esta vez el laboratorio retiene la respuesta HTTP 201 hasta que se agota la espera de la interfaz. La prueba exige que la confirmación aparezca mientras la respuesta sigue retenida, con una sola escritura y una lectura adicional. Se libera la respuesta incluso si la prueba falla.

Al cancelar ese segundo turno, el laboratorio corta la respuesta del cambio a cancelada tras comprobar que PostgREST devolvió una sola fila cancelada. Se exige una única escritura, una consulta de estado filtrada por cita y cliente, y la persistencia del resultado al reabrir Mis citas.

En modo navegador, Playwright sustituye la API de notificaciones y la suscripción del teléfono por un dispositivo simulado. El SDK guarda la suscripción en la base local. El laboratorio comprueba que existe una única suscripción y que la confirmación queda pendiente una sola vez para el cliente. Al cerrar sesión deben desaparecer la suscripción y el envío. El propietario entra en el mismo navegador sin heredar la suscripción del cliente. Activa otro dispositivo simulado y cancela la cita. La cola debe contener un solo aviso de cancelación para el propietario y volver a quedar vacía cuando sale. El cliente conserva el aviso interno en su cuenta. Se usa una dirección ficticia con el formato aceptado por la base sin contactar con el proveedor. El proceso de prueba solo devuelve el resultado de estas comprobaciones.

La quinta cuenta solicita una segunda barbería. Tras su aprobación se comprueban dos catálogos y precios distintos, agendas y datos de estadísticas separados, visibilidad de suscripciones y continuidad de la segunda agenda cuando se suspende la primera. El modo básico excluye Storage. Ninguna prueba automatizada envía avisos a un proveedor real.

### Reservar sin aceptar avisos del sistema

En `--browser` se simula la denegación del permiso de notificaciones del dispositivo. Con Auth y PostgREST locales se confirma una reserva pese a una respuesta retenida y se cancela aunque se pierda la respuesta. Tras cada operación se comprueba que la campana muestre un único aviso nuevo del tipo esperado, sin volver a pedir permiso ni crear una suscripción. PostgreSQL debe mantener vacías las suscripciones y la cola externa. El siguiente recorrido vuelve a permitir avisos mediante una acción explícita. La prueba física del diálogo de permisos en cada sistema se registra por separado.

### Avisos nuevos después de cambiar de cliente

El modo `--browser` abre dos contextos independientes con la interfaz y el SDK reales. La cuenta A activa avisos en ambos. En el contexto compartido cierra sesión y la cuenta B activa una suscripción nueva. La cuenta A mantiene su sesión en el otro contexto.

Cada cliente hace una reserva distinta en la misma barbería. Tras cada confirmación, [el ensayo](push/account-switch.mjs) compara los recuentos de ambas campanas y los destinos de la cola. Comprueba la coincidencia entre cliente, destinatario y suscripción, el estado pendiente y la ausencia de intentos de envío. Las direcciones de prueba se comparan mediante huellas SHA-256. Al salir B solo se retira su entrega y al salir A la cola queda vacía.

Estos resultados cubren la interfaz, las sesiones y la cola de la base local. Para validar la entrega se necesita el [ensayo físico entre teléfonos](../../docs/dispositivos.md#evento-nuevo-tras-cambiar-de-cuenta).

## Ensayo de restauración

Añadir `--restore` al comando con SDK para crear una copia lógica en formato personalizado y restaurarla mediante `pg_restore` en otra base del mismo contenedor.

```sh
node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --restore
```

El archivo y las dos bases se mantienen en memoria temporal. Se cotejan los contenidos sintéticos de las tablas de aplicación, Auth y los esquemas de prueba presentes. También se comparan las definiciones de las políticas y se exige RLS en todas las tablas públicas. Una divergencia interrumpe la prueba. Es un ensayo lógico con los roles del clúster local. Quedan fuera la recreación de roles globales, los archivos binarios externos y las copias de la plataforma alojada.

Antes de ejecutar operaciones, se compara el esquema exportado de ambas bases con el mismo binario de PostgreSQL. Se excluyen del cotejo únicamente las líneas aleatorias de protección de psql. Las copias normalizadas se quedan en el contenedor y nunca se ejecutan. Se incluyen permisos, propietarios, funciones, disparadores y restricciones.

La prueba de la copia cambia de rol entre invitado y usuario autenticado con identidades sintéticas. Comprueba el catálogo, una reserva, el rechazo de un turno ocupado, el aislamiento entre clientes y locales, las notificaciones, la cancelación y la disponibilidad posterior. Se simulan los niveles de sesión AAL1 y AAL2 para verificar la autorización administrativa de PostgreSQL. El alta y el desafío reales del autenticador se prueban por separado en Auth local. Al final se revierte la transacción y se vuelve a comparar el contenido de la copia.

### Recuperación en un clúster vacío

```sh
node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --restore-cluster
```

Este ensayo admite también `--least-privilege`. Usa el mismo contenedor de PostgreSQL para ahorrar espacio y crea otro clúster en memoria con `initdb`, un directorio independiente y el puerto interno 5433. No publica puertos. El origen queda disponible para la comparación. Los roles del laboratorio se reconstruyen desde `roles.sql` con contraseñas nuevas. El archivo lógico no contiene las definiciones de roles globales.

Después de comparar datos, esquema y permisos y de revertir la prueba SQL, el laboratorio recrea Auth y PostgREST con otra clave de firma y los conecta a la base recuperada. El SDK comprueba los perfiles, las agendas, los factores registrados y las solicitudes ficticias. Auth entrega un enlace al buzón SMTP interno. Se exige un único uso, rechazo de una contraseña demasiado corta, cambio válido y rechazo de la contraseña anterior. Estas pruebas funcionales modifican únicamente la copia sintética después de la comparación.

El ensayo no acredita la existencia de una copia alojada, la recuperación de archivos externos, la revocación de sesiones anteriores ni la entrega a buzones reales. No usar credenciales ni copias de producción. Para Storage se mantiene el ensayo separado con `--restore`.

### Comparación con permisos mínimos

```sh
node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --least-privilege --restore
```

El modo opcional comprueba que el laboratorio recién creado solo contiene las cinco cuentas ficticias y que el catálogo sigue vacío. Retira los permisos de mantenimiento, referencias y disparadores de los roles cliente en las tablas públicas de esa base. Verifica también que carecen de permisos de truncado. Después ejecuta los mismos recorridos sobre esa configuración. La prueba normal conserva los permisos del esquema de referencia para poder comparar ambos resultados. Esta opción es exclusiva del laboratorio y no constituye una migración.

## Almacenamiento de imágenes

El modo opcional `--storage` necesita la configuración privada de Storage sin archivos de usuarios. Las políticas y los límites del contenedor de imágenes se aplican solo al servicio desechable del laboratorio. La huella SHA-256 se comprueba antes de arrancar. El servicio utiliza la red interna y guarda los archivos en memoria. Se recomienda disponer de espacio adicional en Docker, especialmente con el controlador VFS.

```sh
node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --restore --storage=../filo-storage-lab.sql
FILO_BROWSER=chromium node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --browser --storage=../filo-storage-lab.sql
```

El modo de navegador también admite WebKit. El archivo JPEG de prueba procede del icono de FILO. El recorrido compara el contenido de los archivos públicos y comprueba por separado quién puede listar o retirar imágenes. Cada propietario opera con una sesión de Auth propia. El proceso del navegador y el de pruebas HTTP no reciben las claves de administración de Storage.

La restauración de PostgreSQL incluye las tablas de metadatos de Storage cuando está activo. En un paso independiente el laboratorio descarga el JPEG ficticio, guarda sus bytes en memoria, retira el objeto y lo vuelve a publicar desde la copia. La prueba exige que el archivo recuperado coincida byte por byte. En producción se requiere un respaldo de archivos independiente de la copia lógica.

## Carga sintética del catálogo

Para medir la consulta en PostgreSQL antes del recorrido de reservas, usa el SDK verificado con la opción siguiente.

```sh
node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --catalog --restore
```

El ensayo prepara 50, 250 y 500 barberías ficticias, con diez servicios por local, dos de ellos inactivos. Cada tamaño se revierte en su propia transacción. Se comprueba que un invitado y un cliente autenticado obtengan ocho servicios activos por establecimiento bajo las políticas de acceso del laboratorio. Un error de visibilidad interrumpe la prueba.

La consulta SQL aproxima la lectura anidada del catálogo. Se descarta la primera ejecución y se muestra la mediana de las cinco siguientes en milisegundos. El ensayo de 500 locales compara también el cliente con la compilación JIT predeterminada, desactivada dentro de la transacción y predeterminada de nuevo. El campo `compiled` indica si PostgreSQL incluyó JIT en el primer plan medido. Se omiten del registro los planes y las filas. No se fija un umbral dependiente del equipo.

Estas mediciones excluyen la red, la traducción de PostgREST y el trabajo del navegador. Antes de proponer ajustes al servicio alojado, contrastar la consulta efectiva y los tiempos en un entorno autorizado con tráfico representativo.

### Consulta del catálogo mediante el SDK y PostgREST

Ejecutar esta modalidad por separado, únicamente con el esquema sin datos y el SDK verificado.

```sh
node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --catalog-rest
```

El laboratorio se inicia desde cero con su red interna y se retira al finalizar, incluso si falla una comprobación. Se cargan lotes acumulativos de 50, 250 y 500 locales ficticios. Cada lote queda confirmado dentro de la base desechable para que las conexiones de PostgREST puedan verlo. Un invitado y un cliente de Auth consultan los mismos campos, filtro y orden de `loadCatalog`. Cada lectura debe devolver todos los locales sin duplicados y ocho servicios activos por local.

El proceso descarta la primera de seis lecturas por caso. Muestra la mediana hasta recibir y analizar el JSON en el SDK, la mediana de ejecución registrada por PostgreSQL, los bytes del último cuerpo, el número de planes con JIT y el método de acceso a servicios. Las medianas se calculan por separado. El ensayo excluye favoritos, interfaz, red móvil y tiempo de inicio de sesión.

Solo en este modo, el rol de conexión local carga `auto_explain` con registro de parámetros desactivado. Los planes se leen del contenedor temporal sin habilitar su consulta por HTTP. Con 500 locales se repite la lectura de cliente tras desactivar JIT y al restablecerlo. PostgREST se reinicia entre ajustes para renovar las conexiones. Conservar solo el resumen agregado y evitar publicar los registros de Docker. No trasladar esta configuración a la base alojada.

## Prueba privada desde dos dispositivos

El modo `--devices` requiere la copia completa de la aplicación, el esquema sin filas y el SDK verificado. Ejecutarlo por separado. Tras preparar y validar los datos ficticios, el proceso sirve FILO Lab en `http://127.0.0.1:3000/filo-lab/` durante un máximo de dos horas. Ctrl+C detiene el servidor y retira el proyecto desechable. Si se interrumpe la máquina, seguir las instrucciones de limpieza del inicio de esta guía.

```sh
node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --devices
```

Desde otra terminal se puede probar el recorrido contra esa instancia local con Playwright. Ejecutar un navegador a la vez.

```sh
FILO_BROWSER=chromium node tests/lab/device-check.mjs
FILO_BROWSER=webkit node tests/lab/device-check.mjs
```

**Pérdida controlada de la respuesta de reserva.** En una ejecución nueva y sin activar push, usar estas dos órdenes en terminales separadas. Esperar al aviso de servidor listo antes de iniciar el navegador.

```sh
FILO_LAB_DROP_BOOKING=1 node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --devices
FILO_LAB_DROP_BOOKING=1 FILO_BROWSER=chromium node tests/lab/device-check.mjs
```

Tras la primera inserción de reserva que devuelve HTTP 201, el servidor cierra la conexión sin entregar esa respuesta. El corte se consume una sola vez por proceso. Iniciar otro laboratorio para WebKit. Un navegador puede repetir el POST a nivel de transporte y recibir el conflicto de exclusión de PostgreSQL. El ensayo comprueba un envío desde la interfaz, una lectura del turno exacto, una sola cita confirmada en Mis citas y la cancelación desde la agenda del propietario. El registro no debe incluir identificadores ni tokens.

Para dispositivos físicos se admite la vista HTTPS autenticada del propietario de este entorno, únicamente en el puerto 3000. Comprobar antes que el puerto esté libre, el acceso sea privado y el origen corresponda al entorno activo. Definir `FILO_DEVICE_ORIGIN` solo en el proceso, con el origen HTTPS exacto de esa vista sin ruta ni barra final. Este modo escucha en las interfaces de la máquina privada. No usar una red pública, reenviar puertos ni publicar el enlace. La autenticación del portal controla el acceso a la vista. Cualquier persona que pueda abrirla puede seleccionar ambos perfiles ficticios.

En el modo estándar de dispositivos, un proceso de Node en el contenedor recibe las consultas por entrada estándar y devuelve una línea JSON por respuesta. Cada petición tiene un identificador temporal y mantiene sus propias cabeceras. Se admiten hasta 32 solicitudes en curso. Si una respuesta tarda más de 12 segundos se descarta, sin reenviar escrituras. El modo de avisos remotos conserva el adaptador anterior para las comprobaciones síncronas de dispositivos emparejados.

La interfaz y el SDK se sirven desde memoria. La aplicación usa una caché separada y solo puede conectarse al mismo origen. El adaptador admite una lista de operaciones de prueba. Transmite los mensajes al contenedor interno mediante entrada estándar, sin exponer puertos de Docker ni reenviar las cookies o credenciales del portal. Las sesiones de cliente y propietario usan Auth local y las consultas conservan los permisos por fila. No se ofrece acceso administrativo, registro, correo externo ni carga de fotos. Web Push está desactivado por defecto. Las reservas ficticias comparten base mientras dure la ejecución. Ver el [protocolo físico](../../docs/dispositivos.md).

### Continuidad de la sesión móvil

Un 503 del portal puede aparecer si la máquina se suspende, vence la sesión o termina el proceso que sirve la interfaz, incluso con la base todavía activa. Antes de reiniciar, comprobar el puerto 3000, el catálogo ficticio, la configuración del portal y los proyectos de Compose. No cambiar la seguridad del teléfono ni exponer la base para resolverlo. Evitar dos laboratorios simultáneos si el disco no admite dos copias de las imágenes.

Si se ve el formulario pero falla el perfil, seguir [la recuperación de acceso](../../docs/dispositivos.md#si-no-se-puede-entrar-en-cuenta). El botón de recuperación abre la raíz de la vista mediante navegación explícita. El POST de acceso nunca se redirige ni se reenvía automáticamente. Se conservan las restricciones de origen. Las respuestas del portal, credenciales y datos de sesión no se muestran en la interfaz de error. La prueba `--watch-browser` simula un bloqueo, límite de solicitudes, servicio no disponible, HTML en lugar del perfil, respuesta incompleta e interrupción de red antes de la entrada normal.

En Linux, con el origen privado confirmado y exportado en la terminal, se puede separar el proceso de esa terminal. El límite del servidor sigue siendo de dos horas. La suspensión de la máquina puede interrumpirlo antes.

```sh
umask 077
log=$(mktemp)
nohup setsid node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --devices </dev/null >"$log" 2>&1 &
```

Esperar el mensaje de inicio en el registro local. Desde otra terminal verificar que la aplicación continúa disponible al cerrar la anterior. Después comprobar el acceso por el portal con la cuenta del titular.

```sh
curl --noproxy '*' -fsS http://127.0.0.1:3000/filo-lab/ | grep -F 'FILO Lab · Prueba privada'
```

Al arrancar, el registro local identifica el proyecto temporal con `Starting ephemeral device lab`. Una vez que el servidor esté escuchando, al recibir `SIGHUP`, `SIGINT` o `SIGTERM` cierra las conexiones y cancela los avisos pendientes. El proceso de pruebas ejecuta la limpieza de Compose. Comprobar que `Removed ephemeral lab` corresponde al mismo proyecto.

Una terminación forzosa, una interrupción durante el arranque o la pérdida de la máquina podrían impedir la limpieza. Si falta el mensaje final, comparar el proyecto del registro con `docker compose ls --all` en el mismo entorno. Revisar etiquetas de proyecto, red interna, ausencia de puertos publicados y montajes externos antes de intervenir. Limitar la retirada al proyecto desechable identificado. Evitar limpiezas globales de Docker.

## Recordatorios y tipos de cambio

Fuera del modo de dispositivos, el recorrido automatizado registra tasas inventadas mediante la sesión administrativa con segundo factor. Verifica la fecha de Caracas, la selección de la última tasa aplicable y el rechazo de tasas iguales a cero, duplicadas o fuera de rango. El modo navegador contrasta el importe aproximado con el precio de prueba. Los teléfonos del laboratorio no reciben estos valores ficticios.

Después de crear las dos barberías se ejecuta la función de recordatorios directamente en una transacción que se revierte. Se ajustan las fechas de los registros sintéticos para probar los límites de 24 horas y tres días. Se comprueban los destinatarios y la cola con dispositivos simulados. Quedan fuera el programador de tareas, la entrega a proveedores y la fuente real de la tasa.

## Recepción local de avisos de reservas

Este modo se ejecuta desde el repositorio completo. Requiere el esquema privado sin filas, el SDK verificado, las dependencias del navegador indicadas arriba y Chromium completo en Linux. El ejecutable reducido de Playwright puede denegar el permiso de notificaciones. Ajusta `FILO_CHROMIUM` si el ejecutable se encuentra en otra ruta.

```sh
npm ci --prefix tests/lab/push --ignore-scripts
FILO_CHROMIUM=/usr/bin/chromium node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --push-browser --restore
```

El modo `--push-browser` ejecuta los ensayos de reservas y recordatorios una sola vez. Antes de revertir cada transacción extrae de los envíos pendientes únicamente el rol y el tipo de aviso. Comprueba los seis eventos esperados, genera dos pares de claves temporales y cifra los mensajes con AES128GCM. La clave del otro receptor debe fallar en cada prueba.

Chromium usa un perfil temporal y dos orígenes independientes de bucle local en los puertos 3448 y 3449. Con las páginas del laboratorio cerradas, el ensayo inyecta los mensajes descifrados mediante el protocolo de pruebas de Chromium. Cada origen recibe tres eventos con el destino correcto. El cliente recibe además dos avisos de laboratorio independientes y un mensaje de prueba con texto libre que debe mostrarse con la vista previa genérica. El ensayo usa la función de FILO para cerrar primero los seis avisos del cliente y verifica que los tres del propietario siguen disponibles. Al terminar cierra los avisos del propietario y el perfil temporal.

Se reproducen las confirmaciones antes de las cancelaciones. Los recordatorios proceden de una transacción independiente. La prueba cubre el registro por el service worker. Quedan fuera el despachador de producción, la latencia, la entrega de Apple y Google y la visibilidad en la pantalla del teléfono. No se utiliza ninguna suscripción física. El modo `--devices` se ejecuta por separado.

## Prueba opcional de Web Push desde el servidor

Esta prueba solo se habilita en la vista HTTPS privada para el titular del teléfono. Las claves VAPID son nuevas en cada ejecución. La clave privada solo vive en el proceso. El navegador recibe la parte pública necesaria para suscribirse. No reutilizar las claves de producción. El servidor necesita salida HTTPS a Apple o Google y el entorno debe mantener la verificación TLS activa.

Desde el repositorio completo, verificar las dependencias del emisor y la firma local. La primera prueba simula HTTPS y comprueba la firma y el descifrado. La segunda necesita Node 22.19 o posterior y OpenSSL. Crea un proxy y un receptor HTTPS de bucle local con un certificado efímero y sin conexión al proveedor.

```sh
npm ci --prefix tests/lab/push --ignore-scripts
npm audit --prefix tests/lab/push
node tests/lab/push/transport-test.mjs
node tests/lab/push/tunnel-test.mjs
```

Con la variable de origen privado configurada y comprobada según la guía anterior, añadir `FILO_LAB_PUSH=1` al entorno del proceso `--devices`. En Linux con Node 22.24 y certificados de sistema, una vez activada la vista privada, ejecutar

```sh
FILO_LAB_PUSH=1 node --use-system-ca tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --devices
```

El [protocolo móvil](../../docs/dispositivos.md#aviso-remoto-opcional) requiere una acción del usuario con una sesión del laboratorio. El servidor acepta solo suscripciones de los servicios compatibles de Apple y Google. Programa un único mensaje fijo a los 30 segundos con una vigencia de 60 segundos para el proveedor. Se admiten seis intentos por ejecución, separados por al menos 30 segundos. Si la conexión se corta antes de transmitir la petición, se permite una segunda conexión tras 400 ms dentro de un plazo total de diez segundos. Se exige TLS verificado. Tras iniciar la escritura, recibir una respuesta HTTP o detectar un certificado inválido, no se reenvía el mensaje. Las suscripciones para esta prueba se procesan en memoria, sin guardarlas en PostgREST. Al terminar, desactivar la suscripción en el teléfono. No registrar el endpoint, las claves, los encabezados ni las respuestas completas del proveedor.

Al pulsar **Desactivar**, el navegador solicita la cancelación del envío al servidor en paralelo con la baja local. Una baja lenta no debe consumir el plazo de 30 segundos. Solo el estado `cancelled` con baja local satisfactoria confirma ambas operaciones. Un aviso que ya salió hacia el proveedor todavía puede llegar. La prueba de cancelación en cola se registra por separado de la cancelación de una cita.

Cada envío voluntario de **Prueba de aviso remoto · v2** usa una etiqueta aleatoria distinta para evitar que dos avisos se sustituyan. No incluye información del cliente, la cita o el teléfono. Se conserva con el resultado en memoria y solo se devuelve a la sesión que lo programó. No se registra en los diagnósticos.

Al volver a la aplicación, si el proveedor aceptó el envío, el navegador consulta `getNotifications` con la etiqueta de ese envío y comprueba que coincida. La coincidencia indica que el aviso sigue presente. La ausencia es inconclusa si se tocó, se descartó, todavía está en camino o el navegador no permite consultarlo. El laboratorio no reenvía avisos para intentar comprobarlo.

La prueba local cifra y descifra el mensaje para un receptor simulado de Apple y dos de Google (rutas `/fcm/send/` y `/wp/send/`). Comprueba la firma y el destino exacto sin contactar a los proveedores. La prueba de cola de Google verifica que una reserva active un solo envío y que una baja previa lo cancele.

Al programar, el proceso imprime `FILO Lab push pending` y después solo una categoría de resultado. Un HTTP 400 del proveedor produce `rejected` y un 413 produce `tooLarge`. Ninguno permite deducir que la reserva haya fallado. Las categorías `transport`, `timeout` y `tls` señalan fallos de conexión. `denied`, `rejected`, `expired`, `limited` y `unavailable` clasifican respuestas HTTP. `uncertain` indica que comenzó el envío y se perdió la respuesta. No repetir la reserva. `failed` cubre errores sin clasificar. El registro omite datos de la sesión y del dispositivo. El detalle de cada intento se consulta desde el teléfono con la sesión que lo programó. Al reiniciar se pierde ese estado. No asociar la salida del proceso a un teléfono concreto si hubo varios intentos simultáneos.

La aceptación del mensaje por el proveedor no demuestra su presentación en el dispositivo. Esta ruta no procesa la cola de citas de producción.

### Una notificación por operación voluntaria

En el [protocolo de reserva](../../docs/dispositivos.md#aviso-vinculado-a-una-reserva-de-prueba), el consentimiento dura tres minutos. En el modo habitual solo se permite una espera activa por laboratorio y cada activación consume uno de los seis intentos. Una reserva o cancelación de la misma sesión debe devolver exactamente un identificador y tener una notificación del tipo correcto visible mediante las políticas del perfil. Si se cumplen las condiciones, se programa un aviso genérico para 30 segundos después. El cierre de sesión o la baja anulan una espera o un envío pendiente. No se guarda la suscripción en la base.

Para verificar el flujo sin teléfono ni contacto con Apple o Google, instalar Chromium y WebKit con Playwright según el README principal y ejecutar en el repositorio completo

```sh
node tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --watch-browser --restore
```

Este modo usa Auth, PostgREST y las notificaciones de la base ficticia. Simula la suscripción, el reloj y la aceptación del proveedor. Prueba la reserva, la cancelación, la baja y la salida en ambos motores. Después programa un aviso independiente, cierra la sesión del cliente sin pulsar **Desactivar** y entra como propietario en el mismo navegador. Comprueba que se canceló el temporizador, que no se heredó la suscripción y que transcurrido un minuto del reloj de prueba no hubo un nuevo envío. Usar por separado de `--devices` y `--browser`. La prueba estática también comprueba la caducidad, la separación de sesiones, el conflicto y el fallo al consultar la notificación.

### Dos clientes en dos teléfonos

El [ensayo de privacidad](../../docs/dispositivos.md#evento-nuevo-tras-cambiar-de-cuenta) usa el mismo portal privado y el mismo límite de dos horas. Configurar el origen privado como en el apartado anterior. Usar exclusivamente el proyecto temporal de Docker.

```sh
FILO_LAB_PAIR=1 FILO_LAB_PUSH=1 node --use-system-ca tests/lab/run.mjs ../filo-lab-schema.sql ../filo-sdk.js --devices
```

El modo ofrece solo los perfiles ficticios de dos clientes y deshabilita el envío independiente. Admite dos esperas simultáneas, una por sesión y destino. Conserva el máximo de seis activaciones, la espera de tres minutos por activación y la separación mínima de 30 segundos entre programaciones. Una segunda operación demasiado cercana conserva la cita y bloquea el segundo aviso.

Cada activación crea o reutiliza un dispositivo ficticio en PostgREST bajo las políticas del cliente. Solo el proceso en memoria conoce la suscripción real. Al salir o desactivar se cancela la espera y se solicita la baja del dispositivo ficticio. La caducidad de la espera descarta la suscripción real y permite reactivar desde la misma sesión.

Si el cliente vuelve a entrar y su registro anterior bloquea la activación, **Avisarme al reservar o cancelar** permite recuperar un único dispositivo ficticio inactivo visible para esa cuenta según las políticas de acceso por fila. El alta nueva consume una activación y reemplaza la sesión anterior sin heredar su suscripción ni su comprobante. Se bloquea la recuperación durante una espera o envío, si la baja quedó sin confirmar, si hay más de un registro propio o si el destino corresponde a otra cuenta. En esos casos usar la sesión original o solicitar otro laboratorio.

Para cada operación se exige un aviso visible para la sesión, dos dispositivos de clientes distintos y una sola entrada pendiente para esa cita y tipo de evento. El proceso comprueba la coincidencia del dispositivo, la cuenta, el aviso y el estado de la cita. Cualquier discrepancia impide el envío. La cola local se consulta sin marcar entregas. El envío voluntario verifica la ruta local y el transporte al teléfono. El despachador alojado requiere una prueba aparte.

El comando `--watch-browser --restore` también recorre este cambio de cliente en dos contextos de cada motor. Verifica ambas confirmaciones, la cancelación tras entrar en un contexto nuevo con otra suscripción y cerrar la sesión anterior y el vaciado de la cola al salir, sin contactar con los proveedores.
