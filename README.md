# Asistente de ventas por WhatsApp con IA
n**Demo en vivo:** https://asistente-ventas-whatsapp.onrender.com (panel: `/panel.html`, clave `demo`). En el plan gratis de Render el primer ingreso puede tardar unos 50 segundos mientras el servidor despierta.

Asistente que **atiende y vende por WhatsApp** para cualquier negocio pequeño: responde con el catálogo real, recomienda productos, arma el pedido con el total exacto, lo registra en un panel y **pasa la conversación a una persona** cuando hace falta.

La demo usa **Dulce Taller**, una repostería de ejemplo. Para otro negocio solo se cambia un archivo JSON.

## Qué hace

| Función | Cómo funciona |
|---|---|
| Responde con datos reales | La IA (Claude) consulta el catálogo con herramientas; precios, totales y pedidos los calcula el código, así que **la IA no puede inventar precios**. |
| Toma pedidos completos | Agrega productos con notas ("que diga Feliz cumpleaños Ana"), suma el domicilio y confirma con nombre y entrega. |
| Paso a una persona | Quejas, pagos o pedidos especiales se marcan en el panel y el asistente deja de responder hasta que alguien del equipo lo devuelva. |
| Panel del negocio | Pedidos con estado (nuevo, preparando, entregado, cancelado), ventas del día y conversaciones; se puede responder al cliente desde ahí. |
| WhatsApp oficial | Webhook de la **WhatsApp Cloud API** de Meta con verificación de firma y sin respuestas duplicadas. |
| Modo demo sin IA | Sin clave de API responde por reglas, así la demo funciona gratis. Si la API de IA falla, el cliente igual recibe respuesta. |

## Cómo está hecho

- **Node.js 20+ y Express 5**, sin base de datos en la demo (la tienda vive en memoria detrás de una interfaz pequeña, lista para cambiarla por PostgreSQL).
- **API de Claude** con el SDK oficial `@anthropic-ai/sdk`:
  - 6 herramientas con esquema estricto (`buscar_productos`, `agregar_al_pedido`, `quitar_del_pedido`, `ver_pedido`, `confirmar_pedido`, `pasar_a_humano`).
  - Un máximo de 6 vueltas por mensaje, para que nunca quede en un ciclo infinito.
  - Instrucciones del negocio en caché (`cache_control`) para pagar menos por cada mensaje.
  - Esfuerzo `low`, porque es una conversación de ventas y debe responder rápido.
  - Modelo de respaldo automático (`fallbacks`) si el principal rechaza un mensaje.
- **Seguridad:**
  - La firma HMAC de Meta se compara en tiempo constante.
  - Clave del panel obligatoria en producción.
  - Límite de 15 mensajes por minuto por conversación.
  - Mensajes de máximo 1000 caracteres.
  - La interfaz no usa `innerHTML` con texto del cliente.
  - Los registros no guardan el texto de los mensajes ni los teléfonos completos.
- **35 pruebas automáticas (Jest + Supertest)** con un cliente de IA falso, así las pruebas no gastan dinero. Cubren:
  - el flujo de compra completo y el paso a humano;
  - el rechazo de la IA y la caída de la API sin dejar el historial a medias;
  - el webhook firmado y los mensajes repetidos por Meta.

  Cobertura: 93 % de líneas.

```
src/
  negocio.js       carga y valida el JSON del negocio; búsqueda sin tildes y con plurales
  tienda.js        conversaciones, carrito, pedidos, paso a humano, límite por minuto
  herramientas.js  herramientas que la IA puede usar (esquemas estrictos)
  asistente.js     ciclo con la API de Claude
  modoDemo.js      respuestas por reglas cuando no hay IA
  atencion.js      decide quién responde cada mensaje (IA, demo o una persona)
  whatsapp.js      webhook de la WhatsApp Cloud API
  app.js           rutas: simulador, panel y webhook
public/            simulador de chat y panel del negocio
negocios/          un JSON por negocio
```

## Probarlo en tu computador

```bash
npm install
npm start          # http://localhost:3000 en modo demo (sin IA)
npm test
```

Con IA: copia `.env.example` a `.env`, pon tu `ANTHROPIC_API_KEY` y vuelve a iniciar. El modelo por defecto es `claude-opus-5-5`; con `BOT_IA_MODELO=claude-haiku-5-5` sale mucho más barato.

Panel: `http://localhost:3000/panel.html` (en local la clave es `demo`; en producción se define `PANEL_CLAVE`).

## Usarlo para otro negocio

1. Copia `negocios/dulce-taller.json` y cambia nombre, tono, horario, domicilio, pagos, políticas, preguntas frecuentes y catálogo.
2. Define `NEGOCIO_ARCHIVO=negocios/tu-negocio.json`.
3. Si el JSON tiene un error (precio negativo, producto repetido, catálogo vacío), la app no arranca y dice qué corregir.

## Conectar un número de WhatsApp real

1. Crea una app en developers.facebook.com con el producto **WhatsApp**.
2. Define `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_VERIFY_TOKEN` y `WHATSAPP_APP_SECRET`.
3. Registra el webhook `https://tu-dominio/webhook/whatsapp` con la misma palabra de verificación y suscríbete a `messages`.

## Autora

Manuela Córdoba Robledo, desarrolladora full stack (Tecnólogo ADSO, SENA, Medellín).
