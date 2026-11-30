// Registros en una línea JSON (fáciles de leer en Render). Nunca se registra el
// texto de los mensajes ni los teléfonos completos: son datos personales.
function registro(nivel, mensaje, datos = {}) {
  if (process.env.NODE_ENV === 'test') return;
  const linea = JSON.stringify({ hora: new Date().toISOString(), nivel, mensaje, ...datos });
  (nivel === 'error' ? console.error : console.log)(linea);
}

const ocultarTelefono = (t) => String(t).replace(/.(?=.{4})/g, '•');

module.exports = { registro, ocultarTelefono };
