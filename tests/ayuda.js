// Cliente de Claude falso: devuelve respuestas guionizadas y guarda lo que se le
// pidió, para probar el asistente sin red y sin gastar dinero.
const { cargarNegocio } = require('../src/negocio');

function clienteFalso(guion) {
  const llamadas = [];
  const pasos = [...guion];
  return {
    llamadas,
    beta: {
      messages: {
        create: async (params) => {
          llamadas.push(structuredClone(params));
          const paso = pasos.shift();
          if (!paso) throw new Error('El guion se quedó sin respuestas');
          if (paso instanceof Error) throw paso;
          return paso;
        },
      },
    },
  };
}

const texto = (t) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: t }] });
const herramienta = (id, name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] });

const negocioDePrueba = () => cargarNegocio('negocios/dulce-taller.json');

module.exports = { clienteFalso, texto, herramienta, negocioDePrueba };
