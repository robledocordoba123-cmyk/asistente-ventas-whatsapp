const { Tienda, MAX_HISTORIAL, MAX_POR_MINUTO } = require('../src/tienda');
const { crearAtencion } = require('../src/atencion');
const { validarNegocio, buscarProductos } = require('../src/negocio');
const { negocioDePrueba } = require('./ayuda');

describe('Tienda', () => {
  let tienda;
  let conv;
  beforeEach(() => {
    tienda = new Tienda(negocioDePrueba());
    conv = tienda.conversacion('web-abc12345');
  });

  test('suma cantidades del mismo producto y calcula el total', () => {
    tienda.agregar(conv, 'brownie', 2);
    tienda.agregar(conv, 'brownie', 1);
    tienda.agregar(conv, 'cupcakes-6', 1);
    expect(tienda.resumen(conv)).toMatchObject({ total: 3 * 6500 + 27000 });
  });

  test.each([
    ['no-existe', 1, /No existe/],
    ['torta-sin-azucar', 1, /no está disponible/],
    ['brownie', 0, /entre 1 y 50/],
    ['brownie', 2.5, /entre 1 y 50/],
  ])('rechaza agregar %s × %s', (id, cantidad, error) => {
    expect(tienda.agregar(conv, id, cantidad).error).toMatch(error);
  });

  test('no confirma pedidos vacíos ni domicilios sin dirección', () => {
    expect(tienda.confirmar(conv, { nombre: 'Ana', entrega: 'recoger' }).error).toMatch(/vacío/);
    tienda.agregar(conv, 'brownie', 1);
    expect(tienda.confirmar(conv, { nombre: 'Ana', entrega: 'domicilio', direccion: ' ' }).error).toMatch(/dirección/);
    expect(tienda.confirmar(conv, { nombre: ' ', entrega: 'recoger' }).error).toMatch(/nombre/);
  });

  test('al confirmar vacía el carrito y numera el pedido', () => {
    tienda.agregar(conv, 'brownie', 1);
    const { pedido } = tienda.confirmar(conv, { nombre: 'Ana', entrega: 'recoger', direccion: '', hora: '' });
    expect(pedido).toMatchObject({ numero: 'P-0001', total: 6500, domicilio: 0, direccion: null, estado: 'nuevo' });
    expect(conv.carrito.size).toBe(0);
  });

  test('recorta el historial sin separar una herramienta de su resultado', () => {
    for (let i = 0; i < MAX_HISTORIAL; i++) {
      conv.historial.push({ role: 'user', content: `mensaje ${i}` });
      conv.historial.push({ role: 'assistant', content: [{ type: 'tool_use', id: `h${i}` }] });
      conv.historial.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: `h${i}` }] });
    }
    tienda.recortarHistorial(conv);
    expect(conv.historial.length).toBeLessThanOrEqual(MAX_HISTORIAL);
    expect(conv.historial[0]).toEqual(expect.objectContaining({ role: 'user', content: expect.any(String) }));
  });

  test('limita los mensajes por minuto', () => {
    const ahora = Date.now();
    for (let i = 0; i < MAX_POR_MINUTO; i++) expect(tienda.excedeLimite(conv, ahora)).toBe(false);
    expect(tienda.excedeLimite(conv, ahora)).toBe(true);
    expect(tienda.excedeLimite(conv, ahora + 61_000)).toBe(false);
  });
});

describe('Datos del negocio', () => {
  test('rechaza un negocio sin catálogo o con precios inválidos', () => {
    expect(() => validarNegocio({ nombre: 'X', tipo: 'x', tono: 'x', horario: 'x', pagos: 'x', catalogo: [] })).toThrow(/vacío/);
    const malo = { ...negocioDePrueba(), catalogo: [{ id: 'a', nombre: 'A', precio: -1 }] };
    expect(() => validarNegocio(malo)).toThrow(/Precio inválido/);
  });

  test('la búsqueda ignora tildes y mayúsculas', () => {
    expect(buscarProductos(negocioDePrueba(), 'CAFÉ').map((p) => p.id)).toEqual(['cafe-origen']);
  });
});

describe('Modo demo (sin IA)', () => {
  const preparar = () => {
    const tienda = new Tienda(negocioDePrueba());
    const atender = crearAtencion({ tienda, clienteIA: null });
    const decir = (texto) => atender({ conversacionId: 'web-demo1234', canal: 'web', texto });
    return { tienda, decir };
  };

  test('completa una compra de principio a fin', async () => {
    const { tienda, decir } = preparar();
    expect((await decir('hola')).respuestas[0]).toMatch(/modo demo/);
    expect((await decir('quiero 2 brownies')).respuestas[0]).toMatch(/2 × \*Brownie/);
    expect((await decir('pedido')).respuestas[0]).toMatch(/\$13\.000/);
    const r = await decir('confirmar Laura, domicilio Cra 70 #44-10');
    expect(r.respuestas[0]).toMatch(/P-0001/);
    expect(tienda.pedidos[0]).toMatchObject({ nombre: 'Laura', entrega: 'domicilio', total: 13000 + 8000 });
  });

  test('busca productos y avisa si están agotados', async () => {
    const { decir } = preparar();
    expect((await decir('cuánto vale la torta de almendras')).respuestas[0]).toMatch(/agotado/);
  });

  test('pasa a una persona cuando lo piden', async () => {
    const { tienda, decir } = preparar();
    await decir('quiero hablar con una persona');
    expect(tienda.conversaciones.get('web-demo1234').conHumano).toBe(true);
    expect((await decir('hola?')).modo).toBe('humano');
  });

  test('ignora mensajes vacíos', async () => {
    const { decir } = preparar();
    expect(await decir('   ')).toMatchObject({ respuestas: [], modo: 'vacio' });
  });
});
