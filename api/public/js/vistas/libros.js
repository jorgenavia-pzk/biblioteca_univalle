// vistas/libros.js — gestión del catálogo (bibliotecario)
//   GET/POST /libros, GET/PUT/DELETE/PATCH /libros/{isbn}, POST /libros/{isbn}/ejemplares,
//   PATCH /libros/{isbn}/ejemplares/{numero}. La baja es inactivar: el historial de préstamos se conserva.

import { api, conParametros } from '../api.js';
import {
  h, vaciar, encabezado, tabla, dosLineas, etiquetaActivo, campo, formulario, dialogo, confirmar, aviso, plural,
} from '../ui.js';
import { disponibles } from './catalogo.js';
import { tablaPrestamos } from './prestamos.js';

const CONDICIONES = [['BUENO', 'Buena'], ['DANADO', 'Dañada'], ['PERDIDO', 'Perdida']];
const SITUACION = { DISPONIBLE: 'Disponible', PRESTADO: 'Prestada', DANADO: 'Dañada', PERDIDO: 'Perdida' };
const ESTADOS = [['activos', 'Activos'], ['baja', 'Dados de baja'], ['todos', 'Todos']];

// Campos del formulario de un libro (alta y edición). La lista de categorías existentes sirve de sugerencia.
function camposLibro(libro = {}, { conIsbn = true } = {}) {
  return [
    conIsbn ? { nombre: 'isbn', etiqueta: 'ISBN', requerido: true, modo: 'numeric', ayuda: '13 dígitos; se aceptan guiones', valor: libro.isbn } : null,
    { nombre: 'titulo', etiqueta: 'Título', requerido: true, valor: libro.titulo },
    { nombre: 'categoria', etiqueta: 'Categoría', requerido: true, valor: libro.categoria, lista: 'lista-categorias', ayuda: 'Si no existe, se crea' },
    { nombre: 'anio_publicacion', etiqueta: 'Año de publicación', tipo: 'number', requerido: true, min: 1450, max: new Date().getFullYear(), valor: libro.anio_publicacion },
    { nombre: 'autores', etiqueta: 'Autores', tipo: 'textarea', requerido: true, filas: 2, valor: (libro.autores ?? '').split(', ').filter(Boolean).join('\n'), ayuda: 'Uno por línea' },
  ].filter(Boolean);
}

function listaCategorias(categorias) {
  return h('datalist', { id: 'lista-categorias' }, categorias.map((c) => h('option', { value: c })));
}

const autoresDe = (texto) => texto.split(/\n|;/).map((a) => a.trim()).filter(Boolean);

// ------------------------------------------------------------------ Lista

export async function vistaLibros(contenedor) {
  const todos = await api.get('/libros');
  const categorias = [...new Set(todos.map((l) => l.categoria))].sort((a, b) => a.localeCompare(b, 'es'));
  const lista = h('div');

  const filtros = h('form', { class: 'filtros', role: 'search' },
    campo({ nombre: 'q', etiqueta: 'Buscar', placeholder: 'Título, autor o ISBN', tipo: 'search', clase: 'campo--ancho' }),
    campo({ nombre: 'categoria', etiqueta: 'Categoría', tipo: 'select', opciones: [['', 'Todas'], ...categorias.map((c) => [c, c])] }),
    campo({ nombre: 'estado', etiqueta: 'Estado', tipo: 'select', opciones: ESTADOS }),
    h('button', { class: 'boton boton--secundario', type: 'submit', texto: 'Buscar' }));

  function mostrar(libros) {
    const estado = filtros.estado.value;
    const visibles = libros.filter((l) => estado === 'todos' || (estado === 'activos' ? l.activo : !l.activo));
    vaciar(lista,
      h('p', { class: 'resumen', texto: plural(visibles.length, 'libro') }),
      tabla({
        etiqueta: 'Libros',
        filas: visibles,
        vacio: 'Ningún libro coincide con la búsqueda.',
        alElegir: (l) => { location.hash = `#/libros/${l.isbn}`; },
        columnas: [
          { titulo: 'Título', valor: (l) => dosLineas(l.titulo, l.autores, 'titulo-libro') },
          { titulo: 'ISBN', valor: (l) => l.isbn },
          { titulo: 'Categoría', valor: (l) => l.categoria },
          { titulo: 'Año', valor: (l) => l.anio_publicacion, clase: 'num' },
          { titulo: 'Disponibles', valor: (l) => disponibles(l), clase: 'num' },
          { titulo: 'Estado', valor: (l) => etiquetaActivo(l.activo) },
        ],
      }));
  }

  filtros.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      mostrar(await api.get(conParametros('/libros', { q: filtros.q.value.trim(), categoria: filtros.categoria.value })));
    } catch (err) {
      aviso(err.message, 'error');
    }
  });
  filtros.estado.addEventListener('change', () => filtros.requestSubmit());

  const agregar = h('button', {
    class: 'boton', type: 'button', texto: 'Agregar libro',
    onclick: () => dialogo('Agregar libro', (cerrar) => formulario({
      campos: [...camposLibro(), { nombre: 'copias', etiqueta: 'Copias iniciales', tipo: 'number', requerido: true, min: 0, max: 999, valor: 1 }],
      extra: listaCategorias(categorias),
      rejilla: false,
      enviar: 'Agregar libro',
      cancelar: cerrar,
      alEnviar: async (d) => {
        const libro = await api.post('/libros', {
          isbn: d.isbn, titulo: d.titulo, categoria: d.categoria,
          anio_publicacion: Number(d.anio_publicacion), autores: autoresDe(d.autores), copias: Number(d.copias),
        });
        cerrar();
        aviso(`Libro agregado: "${libro.titulo}", con ${plural(libro.total_copias, 'copia')}.`);
        location.hash = `#/libros/${libro.isbn}`;
      },
    })),
  });

  vaciar(contenedor,
    encabezado('Libros', 'El catálogo completo, incluidos los libros dados de baja. Elija un libro para ver sus copias y su historial.', agregar),
    filtros,
    lista);
  mostrar(todos);
}

// ------------------------------------------------------------------ Ficha de un libro

export async function vistaLibro(contenedor, isbn) {
  const [libro, prestamos, todos] = await Promise.all([
    api.get(`/libros/${encodeURIComponent(isbn)}`),
    api.get(conParametros('/prestamos', { isbn })),
    api.get('/libros'),
  ]);
  const categorias = [...new Set(todos.map((l) => l.categoria))].sort((a, b) => a.localeCompare(b, 'es'));
  const recargar = () => vistaLibro(contenedor, libro.isbn);

  const editar = h('button', {
    class: 'boton boton--secundario', type: 'button', texto: 'Editar datos',
    onclick: () => dialogo('Editar libro', (cerrar) => formulario({
      campos: camposLibro(libro, { conIsbn: false }),
      extra: listaCategorias(categorias),
      enviar: 'Guardar cambios',
      cancelar: cerrar,
      alEnviar: async (d) => {
        await api.put(`/libros/${libro.isbn}`, {
          titulo: d.titulo, categoria: d.categoria, anio_publicacion: Number(d.anio_publicacion), autores: autoresDe(d.autores),
        });
        cerrar();
        aviso('Cambios guardados.');
        await recargar();
      },
    })),
  });

  const baja = libro.activo
    ? h('button', {
      class: 'boton boton--peligro', type: 'button', texto: 'Dar de baja',
      onclick: async () => {
        if (!await confirmar('Dar de baja', `"${libro.titulo}" dejará de aparecer en el catálogo de los lectores y no se podrá prestar. Su historial se conserva.`, { accion: 'Dar de baja', peligro: true })) return;
        try { await api.borrar(`/libros/${libro.isbn}`); aviso('Libro dado de baja.'); await recargar(); } catch (err) { aviso(err.message, 'error'); }
      },
    })
    : h('button', {
      class: 'boton boton--secundario', type: 'button', texto: 'Reactivar',
      onclick: async () => {
        try { await api.patch(`/libros/${libro.isbn}`, { activo: true }); aviso('Libro reactivado.'); await recargar(); } catch (err) { aviso(err.message, 'error'); }
      },
    });

  // Copias: la condición física se cambia en la tabla; que esté prestada se calcula (no se guarda)
  const tablaCopias = tabla({
    etiqueta: 'Copias',
    filas: libro.copias,
    vacio: 'Este libro no tiene copias. Agregue al menos una para poder prestarlo.',
    columnas: [
      { titulo: 'Copia', valor: (c) => c.numero_copia, clase: 'num' },
      { titulo: 'Situación', valor: (c) => SITUACION[c.situacion] ?? c.situacion },
      {
        titulo: 'Condición física',
        valor: (c) => {
          const select = h('select', { 'aria-label': `Condición de la copia ${c.numero_copia}` },
            CONDICIONES.map(([v, t]) => h('option', { value: v, texto: t, selected: v === c.condicion })));
          select.addEventListener('change', async () => {
            try {
              await api.patch(`/libros/${libro.isbn}/ejemplares/${c.numero_copia}`, { condicion: select.value });
              aviso(`Copia ${c.numero_copia}: condición actualizada.`);
              await recargar();
            } catch (err) {
              aviso(err.message, 'error');
              select.value = c.condicion;
            }
          });
          return select;
        },
      },
    ],
  });

  const agregarCopias = h('form', { class: 'en-linea' },
    campo({ nombre: 'cantidad', etiqueta: 'Agregar copias', tipo: 'number', min: 1, max: 100, valor: 1, requerido: true }),
    h('button', { class: 'boton boton--secundario', type: 'submit', texto: 'Agregar' }));
  agregarCopias.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const nuevas = await api.post(`/libros/${libro.isbn}/ejemplares`, { cantidad: Number(agregarCopias.cantidad.value) });
      aviso(`${plural(nuevas.length, 'copia agregada', 'copias agregadas')}.`);
      await recargar();
    } catch (err) {
      aviso(err.message, 'error');
    }
  });

  vaciar(contenedor,
    h('a', { class: 'volver', href: '#/libros', texto: 'Volver a libros' }),
    encabezado(libro.titulo, libro.autores, editar, baja),
    h('dl', { class: 'ficha' },
      h('dt', { texto: 'ISBN' }), h('dd', { texto: libro.isbn }),
      h('dt', { texto: 'Categoría' }), h('dd', { texto: libro.categoria }),
      h('dt', { texto: 'Año' }), h('dd', { texto: libro.anio_publicacion }),
      h('dt', { texto: 'Disponibles' }), h('dd', {}, disponibles(libro)),
      h('dt', { texto: 'Estado' }), h('dd', {}, etiquetaActivo(libro.activo))),
    h('section', { class: 'seccion' }, h('h2', { texto: 'Copias' }), tablaCopias, h('div', { style: 'margin-top: .75rem' }, agregarCopias)),
    h('section', { class: 'seccion' },
      h('h2', { texto: 'Préstamos de este libro' }),
      tablaPrestamos(prestamos, { alCambiar: recargar, conLibro: false, vacio: 'Este libro todavía no se ha prestado.' })));
}
