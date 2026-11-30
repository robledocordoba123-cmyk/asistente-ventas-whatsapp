// Conexión con la API oficial de WhatsApp Business (Cloud API de Meta).
// Se activa al definir WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_VERIFY_TOKEN
// y WHATSAPP_APP_SECRET. Sin ellas, el proyecto funciona con el simulador web.
const crypto = require('crypto');
const express = require('express');
const { registro, ocultarTelefono } = require('./registro');

const VERSION_API = 'v21.0';

const configurado = () =>
  Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID && process.env.WHATSAPP_VERIFY_TOKEN && process.env.WHATSAPP_APP_SECRET);

// Meta firma cada petición con el secreto de la app; si la firma no coincide,
// alguien se está haciendo pasar por WhatsApp.
function firmaValida(cuerpoCrudo, firma) {
  if (!firma || !cuerpoCrudo) return false;
  const esperada = 'sha256=' + crypto.createHmac('sha256', process.env.WHATSAPP_APP_SECRET).update(cuerpoCrudo).digest('hex');
  const a = Buffer.from(firma);
  const b = Buffer.from(esperada);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function enviarTexto(para, texto) {
  const respuesta = await fetch(`https://graph.facebook.com/${VERSION_API}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: para, type: 'text', text: { body: texto } }),
  });
  if (!respuesta.ok) registro('error', 'WhatsApp no aceptó el mensaje', { estado: respuesta.status, para: ocultarTelefono(para) });
}

function crearRutasWhatsApp(atender) {
  const router = express.Router();
  const yaProcesados = new Set(); // Meta puede reenviar el mismo mensaje

  router.get('/', (req, res) => {
    if (!configurado()) return res.status(404).json({ error: 'WhatsApp no está configurado' });
    const { 'hub.mode': modo, 'hub.verify_token': token, 'hub.challenge': reto } = req.query;
    if (modo === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) return res.status(200).send(String(reto));
    return res.sendStatus(403);
  });

  router.post('/', async (req, res) => {
    if (!configurado()) return res.status(404).json({ error: 'WhatsApp no está configurado' });
    if (!firmaValida(req.cuerpoCrudo, req.get('x-hub-signature-256'))) return res.sendStatus(401);
    res.sendStatus(200); // se responde ya: Meta reintenta si tardamos

    const mensajes = (req.body.entry || []).flatMap((e) => (e.changes || []).flatMap((c) => c.value?.messages || []));
    for (const m of mensajes) {
      if (yaProcesados.has(m.id)) continue;
      yaProcesados.add(m.id);
      if (yaProcesados.size > 5000) yaProcesados.delete(yaProcesados.values().next().value);
      try {
        const texto = m.type === 'text' ? m.text?.body : null;
        const { respuestas } = texto
          ? await atender({ conversacionId: `wa:${m.from}`, canal: 'whatsapp', texto })
          : { respuestas: ['Por ahora solo entiendo mensajes de texto. 🙂'] };
        for (const r of respuestas) await enviarTexto(m.from, r);
      } catch (err) {
        registro('error', 'Error atendiendo un mensaje de WhatsApp', { tipo: err.constructor?.name });
      }
    }
  });

  return router;
}

module.exports = { crearRutasWhatsApp, firmaValida, configurado, enviarTexto };
