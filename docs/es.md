# Vattenfall Nederland

Precios dinámicos de la electricidad y coste de un contrato dinámico de Vattenfall en Países Bajos.

## Instalación

1. En Gladys, abre **Integraciones** y luego la tienda de integraciones externas.
2. Busca **Vattenfall Nederland** y pulsa **Instalar**.
3. Espera a que arranque el contenedor: la integración aparece en la lista.

## Configuración

No hacen falta cuenta ni clave: los precios horarios del mercado neerlandés vienen de la API gratuita EnergyZero (nube). Indica las condiciones de tu contrato:

- **Recargo del proveedor** (EUR/kWh, sin IVA): se suma al precio de mercado. Tómalo de tu contrato; puede ser negativo si hay descuento.
- **IVA** (%): normalmente 21.
- **Precio bajo** y **Precio alto** (EUR/kWh, IVA incluido): reparten los precios en los niveles bajo, normal y alto.
- **Intervalo de actualización**: frecuencia de actualización de los precios (mínimo un minuto).

El botón **Probar el servicio de precios** comprueba que los precios son accesibles.

## Uso

La integración ofrece el dispositivo **Vattenfall dynamic tariff**: precio actual, precio del próximo cuarto de hora y media del día, en EUR/kWh. Añádelo desde la pestaña Descubrimiento y úsalo en paneles, gráficos y escenas.

**Contrato dinámico.** En el asistente de contratos de energía de Gladys, elige la plantilla **Contrato dinámico Vattenfall**. Tu propio contador en Gladys (lector P1, enchufe inteligente...) mide el consumo; la integración valora cada media hora al precio de mercado de ese momento, más el recargo y el IVA. Los precios de mercado también alimentan el calendario tarifario `spot-nl`.

**Límites.** La integración no inicia sesión en tu cuenta de Vattenfall: el consumo viene de tu propio contador y el importe facturado puede diferir ligeramente de la estimación (cuotas fijas, impuesto de energía, redondeos). Los precios del día siguiente aparecen por la tarde, una vez publicados.

## Escenas y paneles

- Disparador **Nivel de precio cambiado**: se activa cuando el precio pasa al nivel bajo, normal o alto. Filtra por el nuevo nivel; las variables son `level`, `previous_level`, `price` y `next_price`.
- Acción **Actualizar los precios**: recarga los precios ahora. Salidas: `current_price`, `level`.
- Acción **Buscar las horas más baratas**: busca el tramo de 0,25 a 12 horas más barato desde ahora. Salidas: `found`, `start_time`, `end_time`, `starts_in_minutes`, `average_price`. Útil para poner en marcha un lavavajillas o una carga del coche.
- Widget **Precio de la electricidad**: precio actual en directo, nivel, próximo cuarto de hora, mejores dos horas y un botón de actualización.

## Ayuda

¿Una pregunta o un problema? Pregunta en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abre un issue en el [repositorio de GitHub](https://github.com/gboulvin/gladys-vattenfall-nederland/issues).
