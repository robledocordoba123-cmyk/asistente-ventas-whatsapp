const { crearApp } = require('./src/app');
const { cargarNegocio } = require('./src/negocio');
const { crearCliente, MODELO } = require('./src/asistente');

const negocio = cargarNegocio();
const clienteIA = crearCliente();
const { app } = crearApp({ negocio, clienteIA });
const puerto = Number(process.env.PORT) || 3000;

app.listen(puerto, () => {
  console.log(`Asistente de ${negocio.nombre} en http://localhost:${puerto} · modo ${clienteIA ? `IA (${MODELO})` : 'demo (sin IA)'}`);
});
