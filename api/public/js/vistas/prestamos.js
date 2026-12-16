// vistas/prestamos.js — el mostrador del bibliotecario: prestar, devolver y ver los préstamos
//   POST /prestamos                  → procedimiento registrar_prestamo del Hito 4 (el trigger valida mora, máximo 3...)
//   POST /prestamos/{id}/devolucion  → procedimiento registrar_devolucion
//   GET  /prestamos?abiertos=&en_mora=&documento=&isbn=

import { api, conParametros } from '../api.js';
import {
  h, vaciar, encabezado, tabla, dosLineas, sello, fecha, plural, campo, aviso, confirmar, errorCarga,
} from '../ui.js';

const PESTANAS = [
  ['abiertos', 'Abiertos', { abiertos: 'true' }],
  ['mora', 'En mora', { en_mora: 'true' }],
  ['devueltos', 'Devueltos', { abiertos: 'false' }],
  ['todos', 'Todos', {}],
];

// Registra la devolución de un préstamo, con confirmación. Devuelve true si se registró.
export async function devolver(prestamo) {
  const ok = await confirmar('Registrar devolución',
    `¿Registrar la devolución de "${prestamo.titulo}" (préstamo ${prestamo.id_prestamo}) por ${prestamo.lector}?`,
    { accion: 'Registrar devolución' });
  if (!ok) return false;
  try {
    const p = await api.post(`/prestamos/${prestamo.id_prestamo}/devolucion`);
    aviso(p.dias_retraso > 0
      ? `Devolución registrada: "${p.titulo}", con ${plural(p.dias_retraso, 'día')} de retraso.`
      : `Devolución registrada: "${p.titulo}", a tiempo.`);
    return true;
  } catch (err) {
    aviso(err.message, 'error');
    return false;
  }
}

// Tabla de préstamos con el botón de devolución en los abiertos
export function tablaPrestamos(prestamos, { alCambiar, conLector = true, conLibro = true, vacio } = {}) {
  const hayDevueltos = prestamos.some((p) => p.fecha_devolucion);
  return tabla({
    etiqueta: 'Préstamos',
    filas: prestamos,
    vacio: vacio ?? 'No hay préstamos en esta lista.',
    columnas: [
      { titulo: 'N.º', valor: (p) => p.id_prestamo, clase: 'num' },
      conLector ? {
        titulo: 'Lector',
        valor: (p) => [h('a', { href: `#/lectores/${encodeURIComponent(p.documento)}`, texto: p.lector }), h('span', { class: 'secundario', texto: p.documento })],
      } : null,
      conLibro
        ? { titulo: 'Libro', valor: (p) => dosLineas(p.titulo, `ISBN ${p.isbn}, copia ${p.numero_copia}`) }
        : { titulo: 'Copia', valor: (p) => p.numero_copia, clase: 'num' },
      { titulo: 'Prestado', valor: (p) => fecha(p.fecha_prestamo), clase: 'fecha' },
      { titulo: 'Vence', valor: (p) => fecha(p.fecha_vencimiento), clase: 'fecha' },
      hayDevueltos ? { titulo: 'Devuelto', clase: 'fecha', valor: (p) => (p.fecha_devolucion ? dosLineas(fecha(p.fecha_devolucion), p.dias_retraso > 0 ? `${plural(p.dias_retraso, 'día')} tarde` : null) : '') } : null,
      { titulo: 'Estado', valor: (p) => sello(p.estado, p.dias_mora) },
      {
        titulo: 'Acciones', clase: 'acciones',
        valor: (p) => (p.fecha_devolucion ? '' : h('button', {
          class: 'boton boton--secundario boton--chico', type: 'button', texto: 'Registrar devolución',
          onclick: async () => { if (await devolver(p)) alCambiar?.(); },
        })),
      },
    ].filter(Boolean),
  });
}

// Formulario "Prestar un libro" (también se usa desde la ficha del lector, con el documento ya puesto)
export function formularioPrestar({ documento = '', alPrestar, enDialogo = false }) {
  const error = h('p', { class: 'error-formulario', role: 'alert' });
  const boton = h('button', { class: 'boton', type: 'submit', texto: 'Prestar' });
  const form = h('form', { class: enDialogo ? '' : 'mostrador', 'aria-label': 'Prestar un libro' },
    enDialogo ? null : h('h2', { texto: 'Prestar un libro' }),
    campo({ nombre: 'documento', etiqueta: 'Documento del lector', requerido: true, valor: documento, modo: 'numeric' }),
    campo({ nombre: 'isbn', etiqueta: 'ISBN del libro', requerido: true, modo: 'numeric', placeholder: '13 dígitos' }),
    enDialogo ? h('div', { class: 'dialogo__pie' }, boton) : boton,
    error);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    boton.disabled = true;
    try {
      const p = await api.post('/prestamos', { documento: form.documento.value.trim(), isbn: form.isbn.value.trim() });
      aviso(`Préstamo ${p.id_prestamo} registrado: "${p.titulo}" (copia ${p.numero_copia}) para ${p.lector}. Vence el ${fecha(p.fecha_vencimiento)}.`);
      form.isbn.value = '';
      if (!enDialogo) form.documento.value = '';
      await alPrestar?.(p);
    } catch (err) {
      error.textContent = err.message;
    } finally {
      boton.disabled = false;
    }
  });
  return form;
}

export async function vistaPrestamos(contenedor) {
  let pestana = 'abiertos';
  const lista = h('div');
  const busqueda = campo({ nombre: 'buscar', etiqueta: 'Documento del lector o ISBN', modo: 'numeric', tipo: 'search', clase: 'campo--ancho' });
  const control = busqueda.querySelector('input');

  const pestanas = h('div', { class: 'pestanas', role: 'tablist', 'aria-label': 'Filtrar préstamos' },
    PESTANAS.map(([id, texto]) => h('button', {
      type: 'button', role: 'tab', id: `pestana-${id}`, 'aria-selected': String(id === pestana), texto,
      onclick: () => {
        pestana = id;
        pestanas.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.id === `pestana-${id}`)));
        cargar();
      },
    })));

  async function cargar() {
    const [, , filtro] = PESTANAS.find(([id]) => id === pestana);
    const texto = control.value.replace(/[-\s]/g, '');
    const porIsbn = /^\d{13}$/.test(texto);
    try {
      const prestamos = await api.get(conParametros('/prestamos', {
        ...filtro, documento: texto && !porIsbn ? texto : '', isbn: porIsbn ? texto : '',
      }));
      vaciar(lista,
        h('p', { class: 'resumen', texto: plural(prestamos.length, 'préstamo') }),
        tablaPrestamos(prestamos, { alCambiar: cargar }));
    } catch (err) {
      vaciar(lista, errorCarga(err));
    }
  }

  const filtros = h('form', { class: 'filtros', role: 'search' },
    busqueda, h('button', { class: 'boton boton--secundario', type: 'submit', texto: 'Buscar' }));
  filtros.addEventListener('submit', (e) => { e.preventDefault(); cargar(); });

  vaciar(contenedor,
    encabezado('Préstamos', 'Registre préstamos y devoluciones. La base de datos rechaza el préstamo si el lector está en mora, ya tiene 3 libros o está dado de baja, o si no quedan copias.'),
    formularioPrestar({ alPrestar: cargar }),
    pestanas,
    filtros,
    lista);
  await cargar();
}
