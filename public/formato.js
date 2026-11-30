// Convierte el *negrita* de WhatsApp en <b> sin usar innerHTML (evita XSS).
function pintarTexto(elemento, texto) {
  const partes = String(texto).split(/(\*[^*\n]+\*)/g);
  for (const parte of partes) {
    if (/^\*[^*\n]+\*$/.test(parte)) {
      const b = document.createElement('b');
      b.textContent = parte.slice(1, -1);
      elemento.append(b);
    } else if (parte) {
      elemento.append(document.createTextNode(parte));
    }
  }
}

const horaCorta = (fecha) => new Date(fecha).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
const pesos = (n) => `$${Number(n).toLocaleString('es-CO')}`;
