// vistas/catalogo.js — el catálogo para el lector (GET /libros, solo libros activos)

import { api, conParametros } from '../api.js';
import { h, vaciar, encabezado, tabla, dosLineas, plural, campo, aviso } from '../ui.js';

export async function vistaCatalogo(contenedor) {
  const todos = await api.get('/libros');
  const categorias = [...new Set(todos.map((l) => l.categoria))].sort((a, b) => a.localeCompare(b, 'es'));

  const resultados = h('div');
  const filtros = h('form', { class: 'filtros', role: 'search' },
    campo({ nombre: 'q', etiqueta: 'Buscar', placeholder: 'Título, autor o ISBN', tipo: 'search', clase: 'campo--ancho' }),
    campo({ nombre: 'categoria', etiqueta: 'Categoría', tipo: 'select', opciones: [['', 'Todas'], ...categorias.map((c) => [c, c])] }),
    campo({ nombre: 'disponibles', etiqueta: 'Solo con copias disponibles', tipo: 'checkbox' }),
    h('button', { class: 'boton', type: 'submit', texto: 'Buscar' }));

  const mostrar = (libros) => vaciar(resultados,
    h('p', { class: 'resumen', texto: plural(libros.length, 'libro') }),
    tabla({
      etiqueta: 'Libros del catálogo',
      filas: libros,
      vacio: 'Ningún libro coincide con la búsqueda. Pruebe con otra palabra o quite los filtros.',
      columnas: [
        { titulo: 'Título', valor: (l) => dosLineas(l.titulo, l.autores, 'titulo-libro') },
        { titulo: 'Categoría', valor: (l) => l.categoria },
        { titulo: 'Año', valor: (l) => l.anio_publicacion, clase: 'num' },
        { titulo: 'ISBN', valor: (l) => l.isbn },
        { titulo: 'Disponibles', clase: 'num', valor: (l) => disponibles(l) },
      ],
    }));

  filtros.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      mostrar(await api.get(conParametros('/libros', {
        q: filtros.q.value.trim(),
        categoria: filtros.categoria.value,
        disponibles: filtros.disponibles.checked ? 'true' : '',
      })));
    } catch (err) {
      aviso(err.message, 'error');
    }
  });

  vaciar(contenedor,
    encabezado('Catálogo', 'Busque un libro y vea cuántas copias hay disponibles. Para pedirlo prestado, acérquese al mostrador con su documento.'),
    filtros,
    resultados);
  mostrar(todos);
}

export function disponibles(libro) {
  if (libro.total_copias === 0) return h('span', { class: 'disponibles disponibles--cero', texto: 'Sin copias' });
  return h('span', {
    class: `disponibles ${libro.disponibles === 0 ? 'disponibles--cero' : ''}`,
    texto: `${libro.disponibles} de ${libro.total_copias}`,
  });
}
