// rutas/reportes.js — los cuatro reportes del proyecto (solo auditor)
//
// Cada reporte es una vista del Hito 2 (reportes.sql) y el rol g08_auditor solo tiene SELECT sobre esas vistas.
// El nombre de una vista NO se puede pasar como parámetro $1 (los parámetros son valores, no nombres): se elige de
// una lista blanca escrita aquí, y el texto que viene en la URL nunca llega al SQL (S24, sección 5.4).

import { Router } from 'express';
import { requiere } from '../auth.js';

export const rutasReportes = Router();

const REPORTES = {
  'libros-mas-prestados': {
    vista: 'reporte_libros_mas_prestados',
    descripcion: 'Reporte 1. Los 20 libros más prestados (con empates en el último puesto)',
  },
  'lectores-que-mas-leen': {
    vista: 'reporte_lectores_mas_leen',
    descripcion: 'Reporte 2. El o los lectores con más libros devueltos',
  },
  morosos: {
    vista: 'reporte_morosos',
    descripcion: 'Reporte 3. Lectores con al menos un préstamo vencido sin devolver (una fila por lector)',
  },
  'prestamos-en-mora': {
    vista: 'reporte_prestamos_en_mora',
    descripcion: 'Reporte 4. Préstamos en mora con correo y teléfono, para enviar la notificación',
  },
};

/**
 * @openapi
 * /reportes:
 *   get:
 *     tags: [Reportes]
 *     summary: Reportes disponibles
 *     responses:
 *       200:
 *         description: Nombre y descripción de cada reporte
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   nombre: { type: string, example: morosos }
 *                   descripcion: { type: string }
 *                   url: { type: string, example: /reportes/morosos }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasReportes.get('/reportes', requiere('auditor'), (req, res) => {
  res.json(Object.entries(REPORTES).map(([nombre, { descripcion }]) => ({
    nombre, descripcion, url: `/reportes/${nombre}`,
  })));
});

/**
 * @openapi
 * /reportes/{nombre}:
 *   get:
 *     tags: [Reportes]
 *     summary: Ejecutar un reporte
 *     description: |
 *       Solo auditor. Fechas relativas a hoy: la mora se calcula en el momento (préstamo abierto con vencimiento
 *       anterior a hoy; el que vence hoy todavía no es mora).
 *     parameters:
 *       - name: nombre
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *           enum: [libros-mas-prestados, lectores-que-mas-leen, morosos, prestamos-en-mora]
 *     responses:
 *       200:
 *         description: Las filas del reporte
 *         content:
 *           application/json:
 *             schema: { type: array, items: { type: object } }
 *             example:
 *               - { lector: Juan David Martínez Ruiz, correo: juan.martinez@correo-ejemplo.edu.co, telefono: '3001000004', titulo: Ficciones, fecha_vencimiento: '2026-11-14', dias_mora: 26 }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasReportes.get('/reportes/:nombre', requiere('auditor'), async (req, res) => {
  const reporte = Object.hasOwn(REPORTES, req.params.nombre) ? REPORTES[req.params.nombre] : null;
  if (!reporte) {
    return res.status(404).json({
      error: `No existe el reporte "${req.params.nombre}". Reportes: ${Object.keys(REPORTES).join(', ')}`,
    });
  }
  const { rows } = await req.db.query(`SELECT * FROM ${reporte.vista}`);   // nombre de la lista blanca, nunca del cliente
  res.json(rows);
});
