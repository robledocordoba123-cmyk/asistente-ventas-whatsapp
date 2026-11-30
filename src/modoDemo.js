// Modo demo: respuestas por reglas, sin IA. Sirve para probar el flujo completo
// (catálogo, pedido, confirmación, paso a humano) sin una clave de API, y es lo
// que responde si la IA no está configurada.
const { buscarProductos, normalizar, pesos } = require('./negocio');

const NUMEROS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };

function listarCatalogo(negocio) {
  const porCategoria = {};
  for (const p of negocio.catalogo.filter((x) => x.disponible)) {
    (porCategoria[p.categoria] ||= []).push(`• ${p.nombre}: *${pesos(p.precio)}*`);
  }
  return Object.entries(porCategoria).map(([c, items]) => `*${c}*\n${items.join('\n')}`).join('\n\n');
}

function textoPedido(tienda, conv) {
  const { items, total } = tienda.resumen(conv);
  if (!items.length) return 'Tu pedido está vacío. Escribe *menú* para ver el catálogo.';
  const lineas = items.map((i) => `• ${i.cantidad} × ${i.nombre}: ${pesos(i.subtotal)}`);
  return `Tu pedido:\n${lineas.join('\n')}\n*Total: ${pesos(total)}* (sin domicilio)\n\nPara confirmar escribe: *confirmar Tu nombre, domicilio Tu dirección* o *confirmar Tu nombre, recoger*.`;
}

function cantidadEn(texto) {
  const numero = texto.match(/\b(\d{1,2})\b/);
  if (numero) return Number(numero[1]);
  const palabra = texto.split(/\s+/).find((p) => NUMEROS[p]);
  return palabra ? NUMEROS[palabra] : 1;
}

function responderDemo(tienda, conv, textoOriginal) {
  const negocio = tienda.negocio;
  const texto = normalizar(textoOriginal).trim();

  if (/\b(persona|humano|asesor|queja)\b/.test(texto)) {
    tienda.pasarAHumano(conv, `Pidió una persona: "${textoOriginal.slice(0, 120)}"`);
    return ['Listo, le aviso a una persona del equipo y te escribe pronto. 🙌'];
  }
  if (texto.startsWith('confirmar')) {
    const [, nombre = '', resto = ''] = textoOriginal.match(/confirmar\s+([^,]+),?\s*(.*)/i) || [];
    const domicilio = /domicilio/i.test(resto);
    const resultado = tienda.confirmar(conv, {
      nombre,
      entrega: domicilio ? 'domicilio' : 'recoger',
      direccion: resto.replace(/domicilio/i, '').trim(),
      hora: '',
    });
    if (resultado.error) return [`No pude confirmar: ${resultado.error}. ${textoPedido(tienda, conv)}`];
    const p = resultado.pedido;
    return [`¡Pedido *${p.numero}* registrado, ${p.nombre}! Total *${pesos(p.total)}*. ${p.entrega === 'domicilio' ? `Lo llevamos a ${p.direccion}.` : 'Te esperamos en la tienda.'} Pagos: ${negocio.pagos}`];
  }
  if (/\b(pedido|carrito|total)\b/.test(texto)) return [textoPedido(tienda, conv)];
  if (/\b(horario|abren|cierran|hora)\b/.test(texto)) return [`Nuestro horario: ${negocio.horario}`];
  if (/\b(domicilio|envio|entrega)\b/.test(texto)) return [`${negocio.entrega.domicilio} ${negocio.entrega.recoger}`];
  if (/\b(pago|pagar|nequi|transferencia)\b/.test(texto)) return [`Recibimos: ${negocio.pagos}`];

  const quiere = /\b(quiero|agrega|agregar|dame|pedir|llevo|me das)\b/.test(texto);
  const encontrados = buscarProductos(negocio, texto.replace(/\b(quiero|agrega|agregar|dame|pedir|precio|cuanto|vale|cuesta)\b/g, ''));
  if (quiere && encontrados.length && encontrados.length < negocio.catalogo.length) {
    const producto = encontrados.find((p) => p.disponible) || encontrados[0];
    const r = tienda.agregar(conv, producto.id, cantidadEn(texto));
    if (r.error) return [`${r.error}. Escribe *menú* para ver otras opciones.`];
    return [`Agregué ${cantidadEn(texto)} × *${producto.nombre}*. ¿Algo más? Escribe *pedido* para ver el total.`];
  }
  if (encontrados.length && encontrados.length < negocio.catalogo.length) {
    const lineas = encontrados.slice(0, 4).map((p) => `• *${p.nombre}*: ${pesos(p.precio)}${p.disponible ? '' : ' (agotado)'}`);
    return [`Esto encontré:\n${lineas.join('\n')}\n\nPara pedir escribe, por ejemplo: *quiero 1 ${encontrados[0].nombre.toLowerCase()}*`];
  }
  return [
    `¡Hola! Soy el asistente de *${negocio.nombre}* (modo demo, sin IA). 🍰\n\n${listarCatalogo(negocio)}\n\nPuedes escribir: *quiero 2 brownies*, *pedido*, *horario*, *domicilio* o *persona*.`,
  ];
}

module.exports = { responderDemo, listarCatalogo };
