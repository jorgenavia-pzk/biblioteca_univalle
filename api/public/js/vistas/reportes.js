// vistas/reportes.js — los cuatro reportes del proyecto (auditor). GET /reportes y GET /reportes/{nombre}.
// Cada reporte es una vista de la base (Hito 2); el auditor solo tiene SELECT sobre esas vistas.

import { api } from '../api.js';
import { h, vaciar, encabezado, tabla, fecha, aviso, plural, descargarCSV } from '../ui.js';

// Nombre legible de cada columna que devuelven las vistas reporte_*
const COLUMNAS = {
  isbn: 'ISBN', titulo: 'Título', autores: 'Autores', prestamos: 'Préstamos',
  documento: 'Documento', nombres: 'Nombres', apellidos: 'Apellidos', libros_leidos: 'Libros leídos',
  lector: 'Lector', correo: 'Correo', telefono: 'Teléfono', fecha_vencimiento: 'Vencía', dias_mora: 'Días de mora',
};
const TITULOS = {
  'libros-mas-prestados': 'Libros más prestados',
  'lectores-que-mas-leen': 'Lectores que más leen',
  morosos: 'Lectores en mora',
  'prestamos-en-mora': 'Préstamos en mora',
};
const NUMERICAS = new Set(['prestamos', 'libros_leidos', 'dias_mora']);

export async function vistaReportes(contenedor, [elegido]) {
  const reportes = await api.get('/reportes');
  const actual = reportes.find((r) => r.nombre === elegido) ?? reportes[0];
  const zona = h('div');

  const pestanas = h('div', { class: 'pestanas', role: 'tablist', 'aria-label': 'Reportes' },
    reportes.map((r) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(r.nombre === actual.nombre),
      texto: TITULOS[r.nombre] ?? r.nombre,
      onclick: () => { location.hash = `#/reportes/${r.nombre}`; },
    })));

  vaciar(contenedor,
    encabezado('Reportes', 'Los cuatro reportes del sistema, calculados en el momento con los datos de la base. Se pueden descargar para abrirlos en Excel.'),
    pestanas,
    zona);

  try {
    const filas = await api.get(`/reportes/${actual.nombre}`);
    const claves = filas.length ? Object.keys(filas[0]) : [];
    const columnas = claves.map((clave) => ({
      clave,
      titulo: COLUMNAS[clave] ?? clave,
      clase: NUMERICAS.has(clave) ? 'num' : clave.startsWith('fecha') ? 'fecha' : undefined,
      valor: (f) => (clave.startsWith('fecha') ? fecha(f[clave]) : f[clave] ?? ''),
    }));
    const hoy = new Date().toISOString().slice(0, 10);

    vaciar(zona,
      h('div', { class: 'encabezado' },
        h('div', {}, h('h2', { texto: TITULOS[actual.nombre] ?? actual.nombre }), h('p', { texto: actual.descripcion })),
        h('div', { class: 'botonera' },
          h('button', {
            class: 'boton boton--secundario', type: 'button', texto: 'Descargar CSV', disabled: filas.length === 0,
            onclick: () => descargarCSV(`${actual.nombre}-${hoy}.csv`, columnas, filas),
          }),
          h('button', { class: 'boton boton--secundario', type: 'button', texto: 'Imprimir', onclick: () => window.print() }))),
      h('p', { class: 'resumen', texto: plural(filas.length, 'fila') }),
      tabla({ etiqueta: TITULOS[actual.nombre], filas, columnas, vacio: 'El reporte no tiene filas con los datos actuales.' }));
  } catch (err) {
    aviso(err.message, 'error');
  }
}
