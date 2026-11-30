// Punto único de entrada para cada mensaje, venga del simulador web o de
// WhatsApp: decide si responde la IA, el modo demo o nadie (porque la atiende
// una persona) y deja todo registrado para el panel.
const { responderConIA } = require('./asistente');
const { responderDemo } = require('./modoDemo');
const { registro } = require('./registro');

const MAX_LARGO = 1000;

function crearAtencion({ tienda, clienteIA }) {
  return async function atender({ conversacionId, canal, texto }) {
    const conv = tienda.conversacion(conversacionId, canal);
    const limpio = String(texto || '').trim().slice(0, MAX_LARGO);
    if (!limpio) return { respuestas: [], modo: 'vacio' };

    if (tienda.excedeLimite(conv)) {
      return { respuestas: ['Recibí muchos mensajes seguidos. Espera un minuto y vuelve a escribir, por favor.'], modo: 'limite' };
    }
    tienda.registrar(conv, 'cliente', limpio);

    // Mientras una persona atiende, el asistente no se mete en la conversación.
    if (conv.conHumano) return { respuestas: [], modo: 'humano' };

    let respuestas;
    let modo = 'demo';
    if (clienteIA) {
      const largoAntes = conv.historial.length;
      try {
        respuestas = await responderConIA(clienteIA, tienda, conv, limpio);
        modo = 'ia';
      } catch (err) {
        // Si la API falla a mitad de camino se deshace lo agregado, para no
        // dejar una herramienta sin su resultado, y responde el modo demo.
        conv.historial.length = largoAntes;
        registro('error', 'La IA no respondió; se usa el modo demo', { estado: err.status, tipo: err.constructor?.name });
        respuestas = responderDemo(tienda, conv, limpio);
      }
    } else {
      respuestas = responderDemo(tienda, conv, limpio);
    }

    for (const r of respuestas) tienda.registrar(conv, 'asistente', r);
    return { respuestas, modo, conHumano: conv.conHumano };
  };
}

module.exports = { crearAtencion, MAX_LARGO };
