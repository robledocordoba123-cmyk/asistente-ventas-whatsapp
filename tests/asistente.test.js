const { Tienda } = require('../src/tienda');
const { crearAtencion } = require('../src/atencion');
const { instrucciones } = require('../src/asistente');
const { DEFINICIONES } = require('../src/herramientas');
const { clienteFalso, texto, herramienta, negocioDePrueba } = require('./ayuda');

function preparar(guion) {
  const tienda = new Tienda(negocioDePrueba());
  const clienteIA = clienteFalso(guion);
  const atender = crearAtencion({ tienda, clienteIA });
  const decir = (t, id = 'web-prueba123') => atender({ conversacionId: id, canal: 'web', texto: t });
  return { tienda, clienteIA, decir };
}

describe('Asistente con IA', () => {
  test('usa las herramientas y el precio sale del catálogo, no de la IA', async () => {
    const { tienda, clienteIA, decir } = preparar([
      herramienta('h1', 'agregar_al_pedido', { producto_id: 'brownie', cantidad: 3, nota: '' }),
      texto('Listo, agregué 3 brownies. ¿Algo más?'),
    ]);
    const r = await decir('quiero 3 brownies');
    expect(r).toMatchObject({ modo: 'ia', respuestas: ['Listo, agregué 3 brownies. ¿Algo más?'] });
    const conv = tienda.conversaciones.get('web-prueba123');
    expect(tienda.resumen(conv).total).toBe(3 * 6500);

    // El resultado de la herramienta vuelve a Claude con el total real.
    const segunda = clienteIA.llamadas[1];
    const resultado = segunda.messages.at(-1).content[0];
    expect(resultado).toMatchObject({ type: 'tool_result', tool_use_id: 'h1' });
    expect(JSON.parse(resultado.content).pedido.total).toBe(19500);
  });

  test('si la herramienta falla se marca como error para que la IA lo explique', async () => {
    const { clienteIA, decir } = preparar([
      herramienta('h1', 'agregar_al_pedido', { producto_id: 'torta-sin-azucar', cantidad: 1, nota: '' }),
      texto('Esa torta está agotada, ¿te sirve la de zanahoria?'),
    ]);
    await decir('una torta sin azúcar');
    const resultado = clienteIA.llamadas[1].messages.at(-1).content[0];
    expect(resultado.is_error).toBe(true);
    expect(resultado.content).toMatch(/no está disponible/);
  });

  test('confirma el pedido completo con domicilio', async () => {
    const { tienda, decir } = preparar([
      herramienta('h1', 'agregar_al_pedido', { producto_id: 'torta-chocolate', cantidad: 1, nota: 'Feliz cumpleaños Ana' }),
      texto('¿A nombre de quién y a qué dirección?'),
      herramienta('h2', 'confirmar_pedido', { nombre: 'Laura', entrega: 'domicilio', direccion: 'Cra 70 #44-10', hora: 'sábado 10 a. m.' }),
      texto('¡Pedido confirmado!'),
    ]);
    await decir('una torta de chocolate que diga Feliz cumpleaños Ana');
    await decir('A nombre de Laura, Cra 70 #44-10, el sábado a las 10');
    expect(tienda.pedidos).toHaveLength(1);
    expect(tienda.pedidos[0]).toMatchObject({ numero: 'P-0001', nombre: 'Laura', total: 68000 + 8000, domicilio: 8000 });
    expect(tienda.pedidos[0].items[0].nota).toBe('Feliz cumpleaños Ana');
  });

  test('guarda la conversación completa para el siguiente turno', async () => {
    const { clienteIA, decir } = preparar([texto('¡Hola Laura!'), texto('Claro que sí')]);
    await decir('Hola, soy Laura');
    await decir('¿Tienen tortas?');
    const roles = clienteIA.llamadas[1].messages.map((m) => m.role);
    expect(roles).toEqual(['user', 'assistant', 'user']);
  });

  test('pasar a humano silencia al asistente hasta que el panel lo devuelve', async () => {
    const { tienda, clienteIA, decir } = preparar([
      herramienta('h1', 'pasar_a_humano', { motivo: 'Queja por un pedido' }),
      texto('Te paso con una persona del equipo.'),
      texto('Hola de nuevo'),
    ]);
    await decir('tengo una queja');
    const mientras = await decir('¿hola?');
    expect(mientras).toMatchObject({ modo: 'humano', respuestas: [] });
    expect(clienteIA.llamadas).toHaveLength(2);

    tienda.devolverAlAsistente('web-prueba123');
    const despues = await decir('hola');
    expect(despues.respuestas).toEqual(['Hola de nuevo']);
  });

  test('si la IA rechaza el mensaje, pasa a una persona', async () => {
    const { tienda, decir } = preparar([{ stop_reason: 'refusal', content: [] }]);
    const r = await decir('mensaje raro');
    expect(r.respuestas[0]).toMatch(/persona/);
    expect(tienda.conversaciones.get('web-prueba123').conHumano).toBe(true);
  });

  test('si la API falla responde el modo demo y no deja el historial a medias', async () => {
    const { tienda, decir } = preparar([
      herramienta('h1', 'ver_pedido', {}),
      Object.assign(new Error('caída'), { status: 529 }),
    ]);
    const r = await decir('horario');
    expect(r.modo).toBe('demo');
    expect(r.respuestas[0]).toMatch(/horario/i);
    expect(tienda.conversaciones.get('web-prueba123').historial).toHaveLength(0);
  });

  test('no se queda en un ciclo infinito de herramientas', async () => {
    const guion = Array.from({ length: 6 }, (_, i) => herramienta(`h${i}`, 'ver_pedido', {}));
    const { clienteIA, decir } = preparar(guion);
    const r = await decir('hola');
    expect(r.respuestas[0]).toMatch(/problema/);
    expect(clienteIA.llamadas).toHaveLength(6);
  });

  test('la petición a Claude usa respaldo, caché y herramientas estrictas', async () => {
    const { clienteIA, decir } = preparar([texto('Hola')]);
    await decir('hola');
    const p = clienteIA.llamadas[0];
    expect(p).toMatchObject({ fallbacks: 'default', betas: ['server-side-fallback-2026-07-01'], output_config: { effort: 'low' } });
    expect(p.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(p.tools.every((t) => t.strict && t.input_schema.additionalProperties === false)).toBe(true);
  });
});

describe('Instrucciones y herramientas', () => {
  test('las instrucciones incluyen los datos del negocio y prohíben inventar precios', () => {
    const s = instrucciones(negocioDePrueba());
    expect(s).toMatch(/Dulce Taller/);
    expect(s).toMatch(/Nunca inventes/);
    expect(s).toMatch(/Nequi/);
  });

  test('cada herramienta exige todos sus campos (modo estricto)', () => {
    for (const h of DEFINICIONES) {
      expect(h.input_schema.required.sort()).toEqual(Object.keys(h.input_schema.properties).sort());
    }
  });
});
