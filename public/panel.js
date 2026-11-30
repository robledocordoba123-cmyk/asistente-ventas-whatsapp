(() => {
  const ESTADOS = ['nuevo', 'preparando', 'entregado', 'cancelado'];
  const NOMBRES = { cliente: 'Cliente', asistente: 'Asistente', persona: 'Equipo' };
  let clave = sessionStorage.getItem('clavePanel') || '';
  let escribiendoEn = null; // no repintar mientras alguien escribe una respuesta

  const $ = (id) => document.getElementById(id);
  const crear = (etiqueta, props = {}, ...hijos) => {
    const el = Object.assign(document.createElement(etiqueta), props);
    el.append(...hijos);
    return el;
  };

  async function api(ruta, opciones = {}) {
    const r = await fetch(`/api/panel${ruta}`, {
      ...opciones,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clave}` },
    });
    if (r.status === 401) {
      salir('Clave incorrecta');
      throw new Error('401');
    }
    return r.json();
  }

  function salir(mensaje) {
    clave = '';
    sessionStorage.removeItem('clavePanel');
    $('contenido').hidden = true;
    $('acceso').hidden = false;
    $('error-acceso').textContent = mensaje || '';
  }

  function pintarPedidos(pedidos) {
    const caja = $('pedidos');
    caja.replaceChildren();
    if (!pedidos.length) return caja.append(crear('p', { className: 'vacio', textContent: 'Aún no hay pedidos. Haz uno desde el simulador.' }));
    for (const p of pedidos) {
      const select = crear('select', { ariaLabel: `Estado del pedido ${p.numero}` });
      for (const e of ESTADOS) select.append(crear('option', { value: e, textContent: e, selected: e === p.estado }));
      select.addEventListener('change', () => api(`/pedidos/${p.numero}`, { method: 'PATCH', body: JSON.stringify({ estado: select.value }) }).then(actualizar));
      const items = crear('ul', {}, ...p.items.map((i) => crear('li', { textContent: `${i.cantidad} × ${i.nombre} · ${pesos(i.subtotal)}${i.nota ? ` · “${i.nota}”` : ''}` })));
      const entrega = p.entrega === 'domicilio' ? `Domicilio a ${p.direccion} (+${pesos(p.domicilio)})` : 'Recoge en tienda';
      caja.append(crear('article', { className: 'pedido' },
        crear('header', {}, crear('b', { textContent: `${p.numero} · ${p.nombre}` }), select),
        items,
        crear('small', { textContent: `${entrega} · ${p.hora} · ${p.canal} · ${horaCorta(p.creado)}` }),
        crear('b', { textContent: `Total ${pesos(p.total)}` }),
      ));
    }
  }

  function pintarConversaciones(conversaciones) {
    const caja = $('conversaciones');
    caja.replaceChildren();
    if (!conversaciones.length) return caja.append(crear('p', { className: 'vacio', textContent: 'Aún no hay conversaciones.' }));
    for (const c of conversaciones) {
      const historial = crear('div', { className: 'historial' });
      for (const m of c.mensajes.slice(-12)) {
        const p = crear('p', {}, crear('b', { textContent: `${NOMBRES[m.de]}: ` }));
        pintarTexto(p, m.texto);
        historial.append(p);
      }
      const art = crear('article', { className: 'conversacion' },
        crear('header', {},
          crear('span', { className: `chip ${c.conHumano ? 'humano' : ''}`, textContent: c.conHumano ? 'Necesita una persona' : 'Asistente' }),
          crear('small', { textContent: `${c.canal} · ${horaCorta(c.actualizada)}` })),
      );
      if (c.motivoHumano) art.append(crear('p', { className: 'motivo', textContent: c.motivoHumano }));
      art.append(historial);
      if (c.conHumano) {
        const campo = crear('input', { placeholder: 'Responder como persona del equipo', maxLength: 1000, ariaLabel: 'Respuesta' });
        campo.addEventListener('focus', () => { escribiendoEn = c.id; });
        campo.addEventListener('blur', () => { escribiendoEn = null; });
        const formulario = crear('form', { className: 'responder' }, campo, crear('button', { className: 'boton frambuesa', textContent: 'Enviar' }));
        formulario.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!campo.value.trim()) return;
          await api(`/conversaciones/${encodeURIComponent(c.id)}/responder`, { method: 'POST', body: JSON.stringify({ texto: campo.value }) });
          escribiendoEn = null;
          actualizar();
        });
        const devolver = crear('button', { className: 'boton claro', type: 'button', textContent: 'Devolver al asistente' });
        devolver.addEventListener('click', () => api(`/conversaciones/${encodeURIComponent(c.id)}/devolver`, { method: 'POST' }).then(actualizar));
        art.append(formulario, crear('p', {}, devolver));
      }
      caja.append(art);
    }
  }

  async function actualizar() {
    if (!clave || escribiendoEn) return;
    try {
      const datos = await api('/resumen');
      $('c-pedidos').textContent = datos.totales.pedidos;
      $('c-ventas').textContent = pesos(datos.totales.ventas);
      $('c-humano').textContent = datos.totales.esperandoPersona;
      pintarPedidos(datos.pedidos);
      pintarConversaciones(datos.conversaciones);
      $('acceso').hidden = true;
      $('contenido').hidden = false;
    } catch { /* 401 ya manejado; otros errores se reintentan */ }
  }

  $('acceso').addEventListener('submit', (e) => {
    e.preventDefault();
    clave = $('clave').value;
    sessionStorage.setItem('clavePanel', clave);
    actualizar();
  });

  fetch('/api/salud').then((r) => r.json()).then((s) => { $('pista-demo').hidden = s.panelDemo !== true; });
  setInterval(actualizar, 4000);
  actualizar();
})();
