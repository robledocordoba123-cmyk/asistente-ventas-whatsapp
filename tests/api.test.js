const crypto = require('crypto');
const request = require('supertest');
const { crearApp } = require('../src/app');
const { negocioDePrueba } = require('./ayuda');

const CLAVE = { Authorization: 'Bearer demo' };

describe('API', () => {
  let app;
  beforeEach(() => {
    ({ app } = crearApp({ negocio: negocioDePrueba() }));
  });

  test('salud informa el modo', async () => {
    const r = await request(app).get('/api/salud');
    expect(r.body).toMatchObject({ ok: true, negocio: 'Dulce Taller', modo: 'demo', whatsapp: false });
  });

  test('el simulador valida la conversación y el texto', async () => {
    expect((await request(app).post('/api/simulador').send({ conversacion: '../x', texto: 'hola' })).status).toBe(400);
    expect((await request(app).post('/api/simulador').send({ conversacion: 'web-abc12345', texto: '' })).status).toBe(400);
    expect((await request(app).post('/api/simulador').set('content-type', 'application/json').send('{malo')).status).toBe(400);
  });

  test('el panel exige la clave', async () => {
    expect((await request(app).get('/api/panel/resumen')).status).toBe(401);
    expect((await request(app).get('/api/panel/resumen').set({ Authorization: 'Bearer otra' })).status).toBe(401);
  });

  test('flujo completo: cliente pide, el panel ve el pedido y cambia su estado', async () => {
    const enviar = (texto) => request(app).post('/api/simulador').send({ conversacion: 'web-abc12345', texto });
    await enviar('quiero 1 torta de zanahoria');
    await enviar('confirmar Ana, recoger');

    const resumen = await request(app).get('/api/panel/resumen').set(CLAVE);
    expect(resumen.body.totales).toMatchObject({ pedidos: 1, ventas: 62000 });
    expect(resumen.body.conversaciones[0].mensajes.length).toBe(4);

    const cambio = await request(app).patch('/api/panel/pedidos/P-0001').set(CLAVE).send({ estado: 'preparando' });
    expect(cambio.body.estado).toBe('preparando');
    expect((await request(app).patch('/api/panel/pedidos/P-0001').set(CLAVE).send({ estado: 'volando' })).status).toBe(400);
    expect((await request(app).patch('/api/panel/pedidos/P-9999').set(CLAVE).send({ estado: 'entregado' })).status).toBe(404);
  });

  test('una persona responde desde el panel y el cliente lo ve en el simulador', async () => {
    await request(app).post('/api/simulador').send({ conversacion: 'web-abc12345', texto: 'quiero una persona' });
    await request(app).post('/api/panel/conversaciones/web-abc12345/responder').set(CLAVE).send({ texto: 'Hola, soy Sara' }).expect(201);
    const r = await request(app).get('/api/simulador/web-abc12345/mensajes?desde=2');
    expect(r.body).toMatchObject({ conHumano: true, mensajes: [expect.objectContaining({ de: 'persona', texto: 'Hola, soy Sara' })] });

    await request(app).post('/api/panel/conversaciones/web-abc12345/devolver').set(CLAVE).expect(200);
    const despues = await request(app).post('/api/simulador').send({ conversacion: 'web-abc12345', texto: 'horario' });
    expect(despues.body.modo).toBe('demo');
  });

  test('cabeceras de seguridad y 404 en JSON', async () => {
    const r = await request(app).get('/api/no-existe');
    expect(r.status).toBe(404);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-powered-by']).toBeUndefined();
  });
});

describe('Webhook de WhatsApp', () => {
  const VARIABLES = { WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_ID: '123', WHATSAPP_VERIFY_TOKEN: 'palabra', WHATSAPP_APP_SECRET: 'secreto' };
  let app;
  let fetchOriginal;
  beforeEach(() => {
    Object.assign(process.env, VARIABLES);
    fetchOriginal = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
    ({ app } = crearApp({ negocio: negocioDePrueba() }));
  });
  afterEach(() => {
    for (const k of Object.keys(VARIABLES)) delete process.env[k];
    global.fetch = fetchOriginal;
  });

  const firmar = (cuerpo) => 'sha256=' + crypto.createHmac('sha256', 'secreto').update(cuerpo).digest('hex');
  const mensaje = (id, texto) =>
    JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id, from: '573001112233', type: 'text', text: { body: texto } }] } }] }] });

  test('verifica el webhook solo con la palabra correcta', async () => {
    await request(app).get('/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=palabra&hub.challenge=42').expect(200, '42');
    await request(app).get('/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=otra&hub.challenge=42').expect(403);
  });

  test('rechaza mensajes sin firma válida', async () => {
    const cuerpo = mensaje('m1', 'hola');
    await request(app).post('/webhook/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', 'sha256=falsa').send(cuerpo).expect(401);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('responde por WhatsApp una sola vez aunque Meta repita el mensaje', async () => {
    const cuerpo = mensaje('m1', 'horario');
    for (let i = 0; i < 2; i++) {
      await request(app).post('/webhook/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', firmar(cuerpo)).send(cuerpo).expect(200);
    }
    await new Promise((r) => setTimeout(r, 20));
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const enviado = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(enviado).toMatchObject({ to: '573001112233', type: 'text' });
    expect(enviado.text.body).toMatch(/horario/i);
  });
});
