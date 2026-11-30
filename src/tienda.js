// Estado de las conversaciones y los pedidos. Vive en memoria para que la demo
// funcione sin base de datos; la interfaz es pequeña para poder cambiarla luego
// por PostgreSQL sin tocar el asistente.
const MAX_HISTORIAL = 40; // mensajes guardados por conversación para la IA
const MAX_POR_MINUTO = 15; // límite anti-abuso por conversación

class Tienda {
  constructor(negocio) {
    this.negocio = negocio;
    this.conversaciones = new Map();
    this.pedidos = [];
  }

  conversacion(id, canal = 'web') {
    if (!this.conversaciones.has(id)) {
      this.conversaciones.set(id, {
        id,
        canal,
        historial: [],
        carrito: new Map(),
        conHumano: false,
        motivoHumano: null,
        mensajes: [],
        recientes: [],
        actualizada: new Date(),
      });
    }
    return this.conversaciones.get(id);
  }

  // true si la conversación superó el límite de mensajes por minuto.
  excedeLimite(conv, ahora = Date.now()) {
    conv.recientes = conv.recientes.filter((t) => ahora - t < 60_000);
    conv.recientes.push(ahora);
    return conv.recientes.length > MAX_POR_MINUTO;
  }

  registrar(conv, de, texto) {
    conv.mensajes.push({ de, texto, hora: new Date() });
    conv.actualizada = new Date();
  }

  // Recorta el historial que se manda a la IA. Siempre corta justo antes de un
  // mensaje escrito por el cliente, para no separar una herramienta de su resultado.
  recortarHistorial(conv) {
    while (conv.historial.length > MAX_HISTORIAL) {
      conv.historial.shift();
      while (conv.historial.length && !esTextoDelCliente(conv.historial[0])) conv.historial.shift();
    }
  }

  producto(id) {
    return this.negocio.catalogo.find((p) => p.id === id);
  }

  agregar(conv, productoId, cantidad, nota = '') {
    const producto = this.producto(productoId);
    if (!producto) return { error: `No existe el producto "${productoId}"` };
    if (!producto.disponible) return { error: `${producto.nombre} no está disponible por ahora` };
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50) return { error: 'La cantidad debe estar entre 1 y 50' };
    const actual = conv.carrito.get(productoId);
    conv.carrito.set(productoId, { cantidad: (actual?.cantidad || 0) + cantidad, nota: nota || actual?.nota || '' });
    return { ok: true, pedido: this.resumen(conv) };
  }

  quitar(conv, productoId) {
    if (!conv.carrito.delete(productoId)) return { error: 'Ese producto no está en el pedido' };
    return { ok: true, pedido: this.resumen(conv) };
  }

  resumen(conv) {
    const items = [...conv.carrito].map(([id, { cantidad, nota }]) => {
      const p = this.producto(id);
      return { id, nombre: p.nombre, cantidad, precioUnidad: p.precio, subtotal: p.precio * cantidad, nota };
    });
    return { items, total: items.reduce((s, i) => s + i.subtotal, 0) };
  }

  confirmar(conv, { nombre, entrega, direccion, hora }) {
    const { items, total } = this.resumen(conv);
    if (items.length === 0) return { error: 'El pedido está vacío' };
    if (!nombre?.trim()) return { error: 'Falta el nombre del cliente' };
    if (!['domicilio', 'recoger'].includes(entrega)) return { error: 'La entrega debe ser "domicilio" o "recoger"' };
    if (entrega === 'domicilio' && !direccion?.trim()) return { error: 'Falta la dirección para el domicilio' };
    const domicilio = entrega === 'domicilio' ? (this.negocio.costoDomicilio ?? 8000) : 0;
    const pedido = {
      numero: `P-${String(this.pedidos.length + 1).padStart(4, '0')}`,
      conversacion: conv.id,
      canal: conv.canal,
      nombre: nombre.trim(),
      entrega,
      direccion: entrega === 'domicilio' ? direccion.trim() : null,
      hora: hora?.trim() || 'sin indicar',
      items,
      domicilio,
      total: total + domicilio,
      estado: 'nuevo',
      creado: new Date(),
    };
    this.pedidos.push(pedido);
    conv.carrito.clear();
    return { ok: true, pedido };
  }

  pasarAHumano(conv, motivo) {
    conv.conHumano = true;
    conv.motivoHumano = motivo || 'El cliente pidió hablar con una persona';
    return { ok: true };
  }

  devolverAlAsistente(id) {
    const conv = this.conversaciones.get(id);
    if (!conv) return null;
    conv.conHumano = false;
    conv.motivoHumano = null;
    return conv;
  }
}

function esTextoDelCliente(mensaje) {
  return mensaje.role === 'user' && typeof mensaje.content === 'string';
}

module.exports = { Tienda, MAX_HISTORIAL, MAX_POR_MINUTO };
