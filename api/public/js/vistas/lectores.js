// vistas/lectores.js — alta, consulta, cambios y baja de lectores (bibliotecario)
//   GET/POST /lectores, GET/PUT/DELETE/PATCH /lectores/{documento}, GET /lectores/{documento}/prestamos
//   La clave inicial de un lector nuevo es su documento (con hash en la base); la cambia en "Mi contraseña".

import { api, conParametros } from '../api.js';
import {
  h, vaciar, encabezado, tabla, dosLineas, etiquetaActivo, campo, formulario, dialogo, confirmar, aviso, plural, errorCarga,
} from '../ui.js';
import { tablaPrestamos, formularioPrestar } from './prestamos.js';

const camposLector = (l = {}) => [
  { nombre: 'nombres', etiqueta: 'Nombres', requerido: true, valor: l.nombres },
  { nombre: 'apellidos', etiqueta: 'Apellidos', requerido: true, valor: l.apellidos },
  { nombre: 'correo', etiqueta: 'Correo', tipo: 'email', requerido: true, valor: l.correo },
  { nombre: 'telefono', etiqueta: 'Teléfono', tipo: 'tel', requerido: false, valor: l.telefono },
];

function situacion(l) {
  return l.en_mora
    ? h('span', { class: 'sello sello--mora', texto: 'En mora' })
    : h('span', { class: 'sello sello--al-dia', texto: 'Al día' });
}

// ------------------------------------------------------------------ Lista

export async function vistaLectores(contenedor) {
  const lista = h('div');
  const filtros = h('form', { class: 'filtros', role: 'search' },
    campo({ nombre: 'q', etiqueta: 'Buscar', placeholder: 'Nombre, correo o documento', tipo: 'search', clase: 'campo--ancho' }),
    campo({ nombre: 'activo', etiqueta: 'Estado', tipo: 'select', opciones: [['true', 'Activos'], ['false', 'Dados de baja'], ['', 'Todos']] }),
    campo({ nombre: 'en_mora', etiqueta: 'Solo los que están en mora', tipo: 'checkbox' }),
    h('button', { class: 'boton boton--secundario', type: 'submit', texto: 'Buscar' }));

  async function cargar() {
    try {
      const lectores = await api.get(conParametros('/lectores', {
        q: filtros.q.value.trim(), activo: filtros.activo.value, en_mora: filtros.en_mora.checked ? 'true' : '',
      }));
      vaciar(lista,
        h('p', { class: 'resumen', texto: plural(lectores.length, 'lector', 'lectores') }),
        tabla({
          etiqueta: 'Lectores',
          filas: lectores,
          vacio: 'Ningún lector coincide con la búsqueda.',
          alElegir: (l) => { location.hash = `#/lectores/${encodeURIComponent(l.documento)}`; },
          columnas: [
            { titulo: 'Lector', valor: (l) => dosLineas(`${l.nombres} ${l.apellidos}`, l.correo) },
            { titulo: 'Documento', valor: (l) => l.documento },
            { titulo: 'Teléfono', valor: (l) => l.telefono ?? '' },
            { titulo: 'Préstamos abiertos', valor: (l) => l.prestamos_abiertos, clase: 'num' },
            { titulo: 'Situación', valor: situacion },
            { titulo: 'Estado', valor: (l) => etiquetaActivo(l.activo) },
          ],
        }));
    } catch (err) {
      vaciar(lista, errorCarga(err));
    }
  }

  filtros.addEventListener('submit', (e) => { e.preventDefault(); cargar(); });
  filtros.activo.addEventListener('change', cargar);
  filtros.en_mora.addEventListener('change', cargar);

  const registrar = h('button', {
    class: 'boton', type: 'button', texto: 'Registrar lector',
    onclick: () => dialogo('Registrar lector', (cerrar) => formulario({
      campos: [
        { nombre: 'documento', etiqueta: 'Documento', requerido: true, modo: 'numeric', ayuda: 'De 6 a 15 dígitos. También será su usuario y su contraseña inicial.' },
        ...camposLector(),
      ],
      enviar: 'Registrar lector',
      cancelar: cerrar,
      alEnviar: async (d) => {
        const lector = await api.post('/lectores', d);
        cerrar();
        aviso(`${lector.nombres} ${lector.apellidos} quedó registrado. Entra con su documento como usuario y contraseña.`);
        location.hash = `#/lectores/${encodeURIComponent(lector.documento)}`;
      },
    })),
  });

  vaciar(contenedor,
    encabezado('Lectores', 'Busque un lector para ver sus préstamos, prestarle un libro o actualizar sus datos.', registrar),
    filtros,
    lista);
  await cargar();
}

// ------------------------------------------------------------------ Ficha de un lector

export async function vistaLector(contenedor, documento) {
  const ruta = `/lectores/${encodeURIComponent(documento)}`;
  const [lector, prestamos] = await Promise.all([api.get(ruta), api.get(`${ruta}/prestamos`)]);
  const recargar = () => vistaLector(contenedor, documento);
  const nombre = `${lector.nombres} ${lector.apellidos}`;

  const editar = h('button', {
    class: 'boton boton--secundario', type: 'button', texto: 'Editar datos',
    onclick: () => dialogo('Editar lector', (cerrar) => formulario({
      campos: camposLector(lector),
      enviar: 'Guardar cambios',
      cancelar: cerrar,
      alEnviar: async (d) => {
        await api.put(ruta, d);
        cerrar();
        aviso('Cambios guardados.');
        await recargar();
      },
    })),
  });

  const prestar = lector.activo ? h('button', {
    class: 'boton', type: 'button', texto: 'Prestar un libro',
    onclick: () => dialogo(`Prestar un libro a ${nombre}`, (cerrar) => formularioPrestar({
      documento: lector.documento, enDialogo: true,
      alPrestar: async () => { cerrar(); await recargar(); },
    })),
  }) : null;

  const baja = lector.activo
    ? h('button', {
      class: 'boton boton--peligro', type: 'button', texto: 'Dar de baja',
      onclick: async () => {
        if (!await confirmar('Dar de baja', `${nombre} no podrá iniciar sesión ni pedir libros. Su historial se conserva.`, { accion: 'Dar de baja', peligro: true })) return;
        try { await api.borrar(ruta); aviso('Lector dado de baja.'); await recargar(); } catch (err) { aviso(err.message, 'error'); }
      },
    })
    : h('button', {
      class: 'boton boton--secundario', type: 'button', texto: 'Reactivar',
      onclick: async () => {
        try { await api.patch(ruta, { activo: true }); aviso('Lector reactivado.'); await recargar(); } catch (err) { aviso(err.message, 'error'); }
      },
    });

  const abiertos = prestamos.filter((p) => !p.fecha_devolucion);
  const enMora = abiertos.filter((p) => p.estado === 'EN MORA');
  let mensaje = null;
  if (!lector.activo) mensaje = h('div', { class: 'mensaje mensaje--ambar', texto: 'Este lector está dado de baja: no puede iniciar sesión ni pedir préstamos.' });
  else if (enMora.length) mensaje = h('div', { class: 'mensaje mensaje--mora', texto: `Tiene ${plural(enMora.length, 'préstamo')} en mora. No puede pedir otro libro hasta devolverlos.` });
  else if (abiertos.length >= 3) mensaje = h('div', { class: 'mensaje mensaje--ambar', texto: 'Ya tiene 3 préstamos abiertos, el máximo permitido.' });

  vaciar(contenedor,
    h('a', { class: 'volver', href: '#/lectores', texto: 'Volver a lectores' }),
    encabezado(nombre, null, prestar, editar, baja),
    mensaje,
    h('dl', { class: 'ficha' },
      h('dt', { texto: 'Documento' }), h('dd', { texto: lector.documento }),
      h('dt', { texto: 'Correo' }), h('dd', { texto: lector.correo }),
      h('dt', { texto: 'Teléfono' }), h('dd', { texto: lector.telefono ?? 'Sin registrar' }),
      h('dt', { texto: 'Préstamos abiertos' }), h('dd', { texto: String(lector.prestamos_abiertos) }),
      h('dt', { texto: 'Situación' }), h('dd', {}, situacion(lector)),
      h('dt', { texto: 'Estado' }), h('dd', {}, etiquetaActivo(lector.activo))),
    h('section', { class: 'seccion' },
      h('h2', { texto: 'Historial de préstamos' }),
      tablaPrestamos(prestamos, { alCambiar: recargar, conLector: false, vacio: 'Este lector todavía no ha pedido libros.' })));
}
