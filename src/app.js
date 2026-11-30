const crypto = require('crypto');
const path = require('path');
const express = require('express');
const { Tienda } = require('./tienda');
const { crearAtencion } = require('./atencion');
const { crearRutasWhatsApp, enviarTexto, configurado: whatsappConfigurado } = require('./whatsapp');
const { MODELO } = require('./asistente');

const ID_WEB = /^web-[a-z0-9]{8,32}$/;

function claveDelPanel() {
  if (process.env.PANEL_CLAVE) return process.env.PANEL_CLAVE;
  if (process.env.NODE_ENV === 'production') throw new Error('Falta PANEL_CLAVE en producción');
  return 'demo';
}

function crearApp({ negocio, clienteIA = null }) {
  const tienda = new Tienda(negocio);
  const atender = crearAtencion({ tienda, clienteIA });
  const clave = claveDelPanel();
  const app = express();

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    next();
  });
  // Se guarda el cuerpo crudo para poder comprobar la firma de WhatsApp.
  app.use(express.json({ limit: '50kb', verify: (req, _res, buf) => { req.cuerpoCrudo = buf; } }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/api/salud', (_req, res) =>
    res.json({ ok: true, negocio: negocio.nombre, modo: clienteIA ? 'ia' : 'demo', modelo: clienteIA ? MODELO : null, whatsapp: whatsappConfigurado(), panelDemo: clave === 'demo' }));

  app.get('/api/negocio', (_req, res) =>
    res.json({ nombre: negocio.nombre, tipo: negocio.tipo, ciudad: negocio.ciudad, horario: negocio.horario, modo: clienteIA ? 'ia' : 'demo' }));

  // ---- Simulador web: el mismo asistente que atiende WhatsApp ----
  app.post('/api/simulador', async (req, res, next) => {
    const { conversacion, texto } = req.body || {};
    if (!ID_WEB.test(conversacion || '')) return res.status(400).json({ error: 'Conversación inválida' });
    if (typeof texto !== 'string' || !texto.trim()) return res.status(400).json({ error: 'Escribe un mensaje' });
    try {
      const resultado = await atender({ conversacionId: conversacion, canal: 'web', texto });
      res.json({ ...resultado, total: tienda.conversaciones.get(conversacion)?.mensajes.length ?? 0 });
    } catch (err) {
      next(err);
    }
  });

  // Mensajes nuevos de una conversación web (p. ej. lo que respondió una persona).
  app.get('/api/simulador/:id/mensajes', (req, res) => {
    const conv = ID_WEB.test(req.params.id) && tienda.conversaciones.get(req.params.id);
    if (!conv) return res.json({ mensajes: [], total: 0, conHumano: false });
    const desde = Number(req.query.desde) || 0;
    res.json({ mensajes: conv.mensajes.slice(desde), total: conv.mensajes.length, conHumano: conv.conHumano });
  });

  // ---- Panel del negocio (protegido con clave) ----
  const panel = express.Router();
  panel.use((req, res, next) => {
    const enviada = Buffer.from((req.get('authorization') || '').replace(/^Bearer /, ''));
    const esperada = Buffer.from(clave);
    if (enviada.length !== esperada.length || !crypto.timingSafeEqual(enviada, esperada)) return res.status(401).json({ error: 'Clave incorrecta' });
    next();
  });

  panel.get('/resumen', (_req, res) => {
    const pedidos = tienda.pedidos;
    const conversaciones = [...tienda.conversaciones.values()]
      .sort((a, b) => b.actualizada - a.actualizada)
      .map((c) => ({
        id: c.id,
        canal: c.canal,
        conHumano: c.conHumano,
        motivoHumano: c.motivoHumano,
        ultimo: c.mensajes.at(-1) || null,
        mensajes: c.mensajes,
        actualizada: c.actualizada,
      }));
    res.json({
      pedidos: [...pedidos].reverse(),
      conversaciones,
      totales: {
        pedidos: pedidos.length,
        ventas: pedidos.filter((p) => p.estado !== 'cancelado').reduce((s, p) => s + p.total, 0),
        esperandoPersona: conversaciones.filter((c) => c.conHumano).length,
      },
    });
  });

  const ESTADOS = ['nuevo', 'preparando', 'entregado', 'cancelado'];
  panel.patch('/pedidos/:numero', (req, res) => {
    const pedido = tienda.pedidos.find((p) => p.numero === req.params.numero);
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado' });
    if (!ESTADOS.includes(req.body?.estado)) return res.status(400).json({ error: `Estado inválido. Usa: ${ESTADOS.join(', ')}` });
    pedido.estado = req.body.estado;
    res.json(pedido);
  });

  panel.post('/conversaciones/:id/responder', async (req, res, next) => {
    const conv = tienda.conversaciones.get(req.params.id);
    const texto = String(req.body?.texto || '').trim().slice(0, 1000);
    if (!conv) return res.status(404).json({ error: 'Conversación no encontrada' });
    if (!texto) return res.status(400).json({ error: 'Escribe un mensaje' });
    try {
      tienda.registrar(conv, 'persona', texto);
      if (conv.canal === 'whatsapp' && whatsappConfigurado()) await enviarTexto(conv.id.replace(/^wa:/, ''), texto);
      res.status(201).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  panel.post('/conversaciones/:id/devolver', (req, res) => {
    const conv = tienda.devolverAlAsistente(req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversación no encontrada' });
    res.json({ ok: true });
  });

  app.use('/api/panel', panel);
  app.use('/webhook/whatsapp', crearRutasWhatsApp(atender));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Mensaje demasiado grande' });
    console.error(err);
    res.status(500).json({ error: 'Error interno' });
  });

  return { app, tienda };
}

module.exports = { crearApp };
