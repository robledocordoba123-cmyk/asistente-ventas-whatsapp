// Carga y valida los datos del negocio. Cambiar de negocio = cambiar el JSON,
// sin tocar el código del asistente.
const fs = require('fs');
const path = require('path');

function validarNegocio(datos) {
  const errores = [];
  for (const campo of ['nombre', 'tipo', 'tono', 'horario', 'pagos']) {
    if (typeof datos[campo] !== 'string' || !datos[campo].trim()) errores.push(`Falta el campo "${campo}"`);
  }
  if (!Array.isArray(datos.catalogo) || datos.catalogo.length === 0) errores.push('El catálogo está vacío');
  const ids = new Set();
  for (const p of datos.catalogo || []) {
    if (!p.id || !p.nombre) errores.push('Hay un producto sin id o sin nombre');
    if (!Number.isInteger(p.precio) || p.precio <= 0) errores.push(`Precio inválido en "${p.id}"`);
    if (ids.has(p.id)) errores.push(`Producto repetido: "${p.id}"`);
    ids.add(p.id);
  }
  if (errores.length) throw new Error(`Datos del negocio inválidos: ${errores.join('; ')}`);
  return datos;
}

function cargarNegocio(archivo = process.env.NEGOCIO_ARCHIVO || 'negocios/dulce-taller.json') {
  const ruta = path.resolve(__dirname, '..', archivo);
  return validarNegocio(JSON.parse(fs.readFileSync(ruta, 'utf8')));
}

const pesos = (n) => `$${n.toLocaleString('es-CO')}`;

// Quita tildes y mayúsculas para comparar textos que escribe la gente.
const normalizar = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Raíz simple para que "brownies" encuentre "brownie" y "tortas" encuentre "torta".
const raiz = (palabra) => (palabra.length > 4 ? palabra.replace(/(es|s)$/, '') : palabra);

// Devuelve los productos ordenados por cuántas palabras coinciden: así
// "torta de zanahoria" pone primero la de zanahoria y no cualquier torta.
function buscarProductos(negocio, texto = '') {
  const palabras = normalizar(texto).split(/[^a-z0-9ñ]+/).filter((p) => p.length > 2).map(raiz);
  if (palabras.length === 0) return negocio.catalogo;
  return negocio.catalogo
    .map((p) => {
      const nombre = normalizar(p.nombre);
      const resto = normalizar(`${p.categoria} ${p.detalle}`);
      const puntos = palabras.reduce((s, w) => s + (nombre.includes(w) ? 2 : resto.includes(w) ? 1 : 0), 0);
      return { p, puntos };
    })
    .filter((x) => x.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos)
    .map((x) => x.p);
}

module.exports = { cargarNegocio, validarNegocio, buscarProductos, normalizar, pesos };
