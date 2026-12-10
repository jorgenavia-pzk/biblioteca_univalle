// rutas/prestamos.js — préstamos y devoluciones (bibliotecario) e historial propio (lector)
//
// Registrar un préstamo y una devolución son los procedimientos del Hito 4: la API hace un solo CALL y la base
// impone todas las reglas (mora, máximo de 3 abiertos, copia en buen estado, lector activo; trigger prestamo_validar).
// El bibliotecario no tiene INSERT ni UPDATE sobre prestamo: el procedimiento es la única puerta (SECURITY DEFINER,
// roles.sql). Un RAISE EXCEPTION de la base llega como 422 con su mensaje (errores.js).

import { Router } from 'express';
import { requiere } from '../auth.js';
import { enTransaccion } from '../db.js';
import { rechazarSiFaltan, texto, isbnLimpio, booleano } from '../validar.js';

export const rutasPrestamos = Router();

/**
 * @openapi
 * /prestamos:
 *   get:
 *     tags: [Préstamos]
 *     summary: Listar préstamos
 *     description: Solo bibliotecario. Del más reciente al más antiguo.
 *     parameters:
 *       - { name: abiertos, in: query, schema: { type: boolean }, description: 'true = sin devolver; false = devueltos' }
 *       - { name: en_mora, in: query, schema: { type: boolean }, description: 'true = solo los vencidos sin devolver' }
 *       - { name: documento, in: query, schema: { type: string }, description: 'Documento del lector' }
 *       - { name: isbn, in: query, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Préstamos
 *         content:
 *           application/json:
 *             schema: { type: array, items: { $ref: '#/components/schemas/Prestamo' } }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasPrestamos.get('/prestamos', requiere('bibliotecario'), async (req, res) => {
  const abiertos = booleano(req.query.abiertos);
  const enMora = booleano(req.query.en_mora);
  if (abiertos === null || enMora === null) {
    return res.status(400).json({ error: 'abiertos y en_mora deben ser true o false' });
  }
  const { rows } = await req.db.query(
    `SELECT * FROM prestamos_detalle
     WHERE ($1::boolean IS NULL OR (fecha_devolucion IS NULL) = $1)
       AND ($2::boolean IS NULL OR (estado = 'EN MORA') = $2)
       AND ($3::text IS NULL OR documento = $3)
       AND ($4::text IS NULL OR isbn = $4)
     ORDER BY id_prestamo DESC`,
    [abiertos ?? null, enMora ?? null, texto(req.query.documento) || null, isbnLimpio(req.query.isbn) || null]);
  res.json(rows);
});

/**
 * @openapi
 * /prestamos/{id}:
 *   get:
 *     tags: [Préstamos]
 *     summary: Consultar un préstamo
 *     parameters:
 *       - $ref: '#/components/parameters/IdPrestamo'
 *     responses:
 *       200:
 *         description: El préstamo
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Prestamo' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasPrestamos.get('/prestamos/:id', requiere('bibliotecario'), async (req, res) => {
  const { rows } = await req.db.query('SELECT * FROM prestamos_detalle WHERE id_prestamo = $1', [req.params.id]);
  if (rows.length === 0) return res.status(404).json({ error: `No existe el préstamo ${req.params.id}` });
  res.json(rows[0]);
});

/**
 * @openapi
 * /prestamos:
 *   post:
 *     tags: [Préstamos]
 *     summary: Registrar un préstamo
 *     description: |
 *       Solo bibliotecario. Llama al procedimiento `registrar_prestamo(documento, isbn, usuario)` del Hito 4: busca la
 *       primera copia disponible, fija el vencimiento a 14 días y deja como responsable al bibliotecario de la sesión.
 *       El trigger `prestamo_validar` rechaza (422) si el lector está en mora, ya tiene 3 préstamos abiertos o está
 *       inactivo; el procedimiento, si no existe el lector o el libro, el libro está inactivo o no quedan copias.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/PrestamoNuevo' }
 *     responses:
 *       201:
 *         description: Préstamo registrado (encabezado Location con su URL)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Prestamo' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasPrestamos.post('/prestamos', requiere('bibliotecario'), async (req, res) => {
  const cuerpo = req.body ?? {};
  if (rechazarSiFaltan(res, cuerpo, ['documento', 'isbn'])) return;
  const documento = texto(cuerpo.documento);
  const isbn = isbnLimpio(cuerpo.isbn);

  // El procedimiento no devuelve el id: en la misma transacción se lee el préstamo abierto que acaba de quedar
  const prestamo = await enTransaccion(req.db, async (cliente) => {
    await cliente.query('CALL registrar_prestamo($1, $2, $3)', [documento, isbn, req.sesion.usuario]);
    const { rows } = await cliente.query(
      `SELECT * FROM prestamos_detalle
       WHERE  documento = $1 AND isbn = $2 AND fecha_devolucion IS NULL
       ORDER BY id_prestamo DESC LIMIT 1`,
      [documento, isbn]);
    return rows[0];
  });
  res.status(201).location(`/prestamos/${prestamo.id_prestamo}`).json(prestamo);
});

/**
 * @openapi
 * /prestamos/{id}/devolucion:
 *   post:
 *     tags: [Préstamos]
 *     summary: Registrar la devolución de un préstamo
 *     description: |
 *       Solo bibliotecario. Llama al procedimiento `registrar_devolucion(id, usuario)` del Hito 4. Es un POST sobre una
 *       sub-ruta porque la devolución no crea ni borra el préstamo: es una acción con reglas que lo cierra (S24, 7.2).
 *       La copia vuelve a quedar disponible y el lector sale de la mora (se calcula, no hay nada más que actualizar).
 *       Un lector en mora sí puede devolver.
 *     parameters:
 *       - $ref: '#/components/parameters/IdPrestamo'
 *     responses:
 *       200:
 *         description: El préstamo cerrado, con `dias_retraso`
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Prestamo' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 *       422:
 *         description: El préstamo ya fue devuelto
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *             example: { error: 'El préstamo 7 ya fue devuelto el 2026-11-30', codigo: P0001 }
 */
rutasPrestamos.post('/prestamos/:id/devolucion', requiere('bibliotecario'), async (req, res) => {
  const prestamo = await enTransaccion(req.db, async (cliente) => {
    const { rowCount } = await cliente.query(
      'SELECT 1 FROM prestamos_detalle WHERE id_prestamo = $1', [req.params.id]);
    if (rowCount === 0) return null;
    await cliente.query('CALL registrar_devolucion($1, $2)', [req.params.id, req.sesion.usuario]);
    const { rows } = await cliente.query(
      'SELECT * FROM prestamos_detalle WHERE id_prestamo = $1', [req.params.id]);
    return rows[0];
  });
  if (!prestamo) return res.status(404).json({ error: `No existe el préstamo ${req.params.id}` });
  res.json(prestamo);
});

/**
 * @openapi
 * /mis-prestamos:
 *   get:
 *     tags: [Préstamos]
 *     summary: Mi historial de préstamos (lector)
 *     description: |
 *       Solo lector. Usa la función `prestamos_de` con el documento **de la sesión**, nunca uno que venga en la URL:
 *       todos los lectores comparten el rol g08_lector, así que si el documento viniera de afuera un lector podría
 *       pedir el historial de otro cambiando un número.
 *     responses:
 *       200:
 *         description: Sus préstamos, del más reciente al más antiguo
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id_prestamo: { type: integer }
 *                   isbn: { type: string }
 *                   titulo: { type: string }
 *                   numero_copia: { type: integer }
 *                   fecha_prestamo: { type: string, format: date }
 *                   fecha_vencimiento: { type: string, format: date }
 *                   fecha_devolucion: { type: string, format: date, nullable: true }
 *                   estado: { type: string, enum: [ABIERTO, EN MORA, DEVUELTO] }
 *                   dias_mora: { type: integer }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasPrestamos.get('/mis-prestamos', requiere('lector'), async (req, res) => {
  const { rows } = await req.db.query('SELECT * FROM prestamos_de($1)', [req.sesion.documento]);
  res.json(rows);
});
