// Herramientas que la IA puede usar. La IA decide CUÁNDO usarlas, pero los
// precios, el carrito y los pedidos los calcula siempre este código: así la IA
// no puede inventar un precio ni confirmar un pedido que no existe.
const { buscarProductos } = require('./negocio');

const objeto = (propiedades) => ({
  type: 'object',
  properties: propiedades,
  required: Object.keys(propiedades),
  additionalProperties: false,
});

const DEFINICIONES = [
  {
    name: 'buscar_productos',
    description: 'Busca en el catálogo real del negocio. Úsala antes de mencionar cualquier precio, producto o disponibilidad. Con texto vacío devuelve todo el catálogo.',
    input_schema: objeto({ texto: { type: 'string', description: 'Palabras de búsqueda, p. ej. "torta chocolate". Vacío para ver todo.' } }),
  },
  {
    name: 'agregar_al_pedido',
    description: 'Agrega un producto al pedido en curso del cliente, solo cuando el cliente lo pidió claramente.',
    input_schema: objeto({
      producto_id: { type: 'string', description: 'El id exacto que devolvió buscar_productos.' },
      cantidad: { type: 'integer', description: 'Unidades, entre 1 y 50.' },
      nota: { type: 'string', description: 'Indicación del cliente (p. ej. "que diga Feliz cumpleaños Ana"). Vacío si no hay.' },
    }),
  },
  {
    name: 'quitar_del_pedido',
    description: 'Quita un producto del pedido en curso.',
    input_schema: objeto({ producto_id: { type: 'string' } }),
  },
  {
    name: 'ver_pedido',
    description: 'Muestra los productos y el total del pedido en curso.',
    input_schema: objeto({}),
  },
  {
    name: 'confirmar_pedido',
    description: 'Registra el pedido. Úsala solo después de mostrar el resumen con el total y de que el cliente diga que sí, y cuando ya tengas su nombre y la forma de entrega.',
    input_schema: objeto({
      nombre: { type: 'string', description: 'Nombre de quien recibe.' },
      entrega: { type: 'string', enum: ['domicilio', 'recoger'] },
      direccion: { type: 'string', description: 'Dirección completa si es domicilio; vacío si recoge en tienda.' },
      hora: { type: 'string', description: 'Fecha u hora deseada en palabras del cliente; vacío si no la dijo.' },
    }),
  },
  {
    name: 'pasar_a_humano',
    description: 'Pasa la conversación a una persona del equipo: quejas, pagos, cambios a pedidos confirmados, tortas personalizadas, o si el cliente lo pide. Después de usarla, despídete diciendo que una persona responderá pronto.',
    input_schema: objeto({ motivo: { type: 'string', description: 'Resumen corto del motivo para la persona que va a atender.' } }),
  },
].map((h) => ({ ...h, strict: true }));

function ejecutarHerramienta(nombre, entrada, { tienda, conv }) {
  switch (nombre) {
    case 'buscar_productos': {
      const encontrados = buscarProductos(tienda.negocio, entrada.texto);
      return encontrados.length
        ? encontrados.map(({ id, nombre: n, categoria, precio, detalle, disponible }) => ({ id, nombre: n, categoria, precio, detalle, disponible }))
        : { mensaje: 'No hay productos que coincidan. Ofrece ver el catálogo completo.' };
    }
    case 'agregar_al_pedido':
      return tienda.agregar(conv, entrada.producto_id, entrada.cantidad, entrada.nota);
    case 'quitar_del_pedido':
      return tienda.quitar(conv, entrada.producto_id);
    case 'ver_pedido':
      return tienda.resumen(conv);
    case 'confirmar_pedido':
      return tienda.confirmar(conv, entrada);
    case 'pasar_a_humano':
      return tienda.pasarAHumano(conv, entrada.motivo);
    default:
      return { error: `Herramienta desconocida: ${nombre}` };
  }
}

module.exports = { DEFINICIONES, ejecutarHerramienta };
