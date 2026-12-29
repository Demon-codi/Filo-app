# FILO · Barberías de Maturín

Aplicación web instalable para encontrar barberías, gestionar agendas y reservar en Maturín, Monagas. El [sitio desplegado](https://demon-codi.github.io/Filo-app/) usa servicios reales. La decisión de iniciar la beta se registra en el [estado del piloto](docs/estado-beta.md).

El cliente usa FILO gratis y paga el corte en bolívares directamente en la barbería. Los precios en dólares son referencias. FILO no cobra comisiones ni procesa pagos de clientes. Cada establecimiento tiene 30 días de prueba desde su aprobación y después una suscripción mensual de US$5 por barbería, pagadera por Pago Móvil en bolívares a la tasa oficial del BCV vigente el día del pago. FILO verifica manualmente la referencia del abono.

## Desarrollo y pruebas

El sitio es estático. Abrir una copia local de la web sin cambiar su configuración conecta con el servicio real. Para probar operaciones con datos ficticios, usar los recorridos siguientes.

Desde la raíz, con Node.js 22, Python 3 y las dependencias de sistema de Playwright, ejecutar

```sh
npm install --no-save --package-lock=false playwright@1.55.1
npx playwright install chromium webkit
node tests/static-checks.mjs
FILO_BROWSER=chromium node tests/browser-smoke.mjs
FILO_BROWSER=webkit node tests/browser-smoke.mjs
```

Ejecutar los recorridos uno por uno con el puerto local 8765 disponible. Playwright sustituye el SDK por una simulación, bloquea los servicios externos y usa una sesión temporal por ejecución. El [laboratorio de integración](tests/lab/README.md) prueba por separado PostgreSQL, Auth, PostgREST y, opcionalmente, el SDK real.

- [Estado de la beta y lista de lanzamiento](docs/estado-beta.md)
- [Operación técnica, despliegue y reversión](docs/operacion.md)
- [Protocolo físico para iPhone y Android](docs/dispositivos.md)
- [Borradores legales sin aprobar](docs/legal-draft.md)

El recorrido de navegador también actualiza una PWA de prueba en un origen local separado. Bloquea accesos externos, comprueba la conservación del almacenamiento y exige abrir la interfaz desde la caché con el servidor detenido. Si WebKit falla al simular la desconexión, solo se admite como limitación del motor cuando una página de control con un trabajador independiente reproduce el mismo error. En ese caso se emite una advertencia y la recarga en modo avión sigue pendiente de prueba física.

<!-- FILO: prueba de protección de rama -->
