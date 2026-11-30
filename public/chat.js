(() => {
  const lista = document.getElementById('mensajes');
  const formulario = document.getElementById('formulario');
  const campo = document.getElementById('texto');
  const boton = document.getElementById('enviar');
  const estado = document.getElementById('estado');

  // Cada pestaña es un "cliente" distinto; el id se guarda para no perder el chat al recargar.
  let id = sessionStorage.getItem('conversacion');
  if (!/^web-[a-z0-9]{8,32}$/.test(id || '')) {
    id = `web-${crypto.getRandomValues(new Uint32Array(2)).reduce((s, n) => s + n.toString(36), '')}`.slice(0, 24);
    sessionStorage.setItem('conversacion', id);
  }
  let vistos = 0; // mensajes de la conversación ya pintados

  function burbuja(de, texto, hora = new Date()) {
    lista.querySelector('.aviso:only-child')?.remove();
    const div = document.createElement('div');
    div.className = `burbuja ${de}`;
    pintarTexto(div, texto);
    const t = document.createElement('time');
    t.textContent = horaCorta(hora);
    div.append(t);
    lista.append(div);
    lista.scrollTop = lista.scrollHeight;
  }

  function aviso(texto) {
    const p = document.createElement('p');
    p.className = 'aviso';
    p.textContent = texto;
    lista.append(p);
    lista.scrollTop = lista.scrollHeight;
  }

  function mostrarEscribiendo(si) {
    lista.querySelector('.escribiendo')?.remove();
    estado.textContent = si ? 'escribiendo…' : 'en línea';
    if (!si) return;
    const e = document.createElement('div');
    e.className = 'escribiendo';
    e.innerHTML = '<i></i><i></i><i></i>';
    lista.append(e);
    lista.scrollTop = lista.scrollHeight;
  }

  async function enviar(texto) {
    burbuja('cliente', texto);
    boton.disabled = true;
    mostrarEscribiendo(true);
    try {
      const r = await fetch('/api/simulador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversacion: id, texto }),
      });
      const datos = await r.json();
      mostrarEscribiendo(false);
      if (!r.ok) return aviso(datos.error || 'No se pudo enviar');
      vistos = Math.max(vistos, datos.total || 0);
      for (const respuesta of datos.respuestas) burbuja('asistente', respuesta);
      if (datos.modo === 'humano' || (datos.conHumano && !datos.respuestas.length)) aviso('Una persona del equipo te responderá aquí.');
    } catch {
      mostrarEscribiendo(false);
      aviso('Sin conexión. Intenta de nuevo.');
    } finally {
      boton.disabled = false;
      campo.focus();
    }
  }

  // Trae lo que respondió una persona desde el panel.
  async function revisarNuevos() {
    try {
      const r = await fetch(`/api/simulador/${id}/mensajes?desde=${vistos}`);
      const { mensajes = [], total = 0 } = await r.json();
      for (const m of mensajes) if (m.de === 'persona') burbuja('persona', m.texto, m.hora);
      vistos = Math.max(vistos, total);
    } catch { /* se reintenta en la siguiente vuelta */ }
  }
  setInterval(revisarNuevos, 3000);

  formulario.addEventListener('submit', (e) => {
    e.preventDefault();
    const texto = campo.value.trim();
    if (!texto || boton.disabled) return;
    campo.value = '';
    enviar(texto);
  });
  document.getElementById('sugerencias').addEventListener('click', (e) => {
    if (e.target.tagName === 'BUTTON' && !boton.disabled) enviar(e.target.textContent);
  });

  fetch('/api/negocio').then((r) => r.json()).then((n) => {
    document.getElementById('nombre-negocio').textContent = n.nombre;
    document.getElementById('modo').textContent = n.modo === 'ia' ? 'IA' : 'Demo';
    document.getElementById('modo').title = n.modo === 'ia' ? 'Responde la IA (Claude)' : 'Modo demo: respuestas por reglas, sin IA';
  });

  // Al recargar, se repinta la conversación de esta pestaña.
  fetch(`/api/simulador/${id}/mensajes?desde=0`).then((r) => r.json()).then(({ mensajes = [] }) => {
    for (const m of mensajes) burbuja(m.de, m.texto, m.hora);
    vistos = mensajes.length;
  });
})();
