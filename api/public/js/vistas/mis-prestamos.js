// vistas/mis-prestamos.js — historial del lector (GET /mis-prestamos: la API usa el documento de la sesión)

import { api } from '../api.js';
import { h, vaciar, encabezado, tabla, dosLineas, sello, fecha, plural } from '../ui.js';

export async function vistaMisPrestamos(contenedor) {
  const prestamos = await api.get('/mis-prestamos');
  const abiertos = prestamos.filter((p) => !p.fecha_devolucion);
  const enMora = abiertos.filter((p) => p.estado === 'EN MORA');

  let mensaje;
  if (enMora.length > 0) {
    const peor = Math.max(...enMora.map((p) => p.dias_mora));
    mensaje = h('div', { class: 'mensaje mensaje--mora', role: 'status' },
      h('strong', { texto: `Tiene ${plural(enMora.length, 'préstamo')} en mora` }),
      ` (el más atrasado, ${plural(peor, 'día')}). Mientras no los devuelva no puede pedir otro libro.`);
  } else if (abiertos.length > 0) {
    const proximo = abiertos.map((p) => p.fecha_vencimiento).sort()[0];
    mensaje = h('div', { class: 'mensaje mensaje--info', role: 'status' },
      `Tiene ${plural(abiertos.length, 'préstamo abierto', 'préstamos abiertos')}. El próximo vence el ${fecha(proximo)}.`);
  } else {
    mensaje = h('div', { class: 'mensaje mensaje--info', role: 'status', texto: 'No tiene préstamos abiertos. Puede pedir hasta 3 libros a la vez.' });
  }

  vaciar(contenedor,
    encabezado('Mis préstamos', 'Sus préstamos, del más reciente al más antiguo. El plazo de cada préstamo es de 14 días.'),
    mensaje,
    tabla({
      etiqueta: 'Mis préstamos',
      filas: prestamos,
      vacio: 'Todavía no ha pedido libros prestados.',
      columnas: [
        { titulo: 'Libro', valor: (p) => dosLineas(p.titulo, `ISBN ${p.isbn}, copia ${p.numero_copia}`, 'titulo-libro') },
        { titulo: 'Prestado', valor: (p) => fecha(p.fecha_prestamo), clase: 'fecha' },
        { titulo: 'Vence', valor: (p) => fecha(p.fecha_vencimiento), clase: 'fecha' },
        { titulo: 'Devuelto', valor: (p) => fecha(p.fecha_devolucion) || 'Sin devolver', clase: 'fecha' },
        { titulo: 'Estado', valor: (p) => sello(p.estado, p.dias_mora) },
      ],
    }));
}
