// rutas/lectores.js — alta, consulta, cambios y baja de lectores (solo bibliotecario)
//
// El bibliotecario no tiene permisos sobre la tabla usuario (ahí también están las cuentas del personal y los hashes):
// lee la vista lectores y escribe con las funciones registrar_lector, actualizar_lector y cambiar_estado_lector
// (api.sql), que fijan el rol LECTOR. La clave inicial de un lector es su documento, igual que en la carga CSV del
// Hito 2; se guarda con hash bcrypt y el lector la cambia con POST /mi-cuenta/contrasena.

import { Router } from 'express';
import { requiere, hashContrasena, cerrarSesionesDe } from '../auth.js';
import { rechazarSiFaltan, texto, telefonoLimpio, booleano } from '../validar.js';

export const rutasLectores = Router();

const NO_EXISTE = { error: 'No existe un lector con ese documento' };

/**
 * @openapi
 * /lectores:
 *   get:
 *     tags: [Lectores]
 *     summary: Listar y buscar lectores
 *     description: Solo bibliotecario. Incluye préstamos abiertos y si está en mora (calculados con las funciones del Hito 4).
 *     parameters:
 *       - { name: q, in: query, schema: { type: string }, description: 'Texto en nombres, apellidos o correo, o el documento exacto', example: lopez }
 *       - { name: en_mora, in: query, schema: { type: boolean }, description: 'Solo los que están (true) o no están (false) en mora' }
 *       - { name: activo, in: query, schema: { type: boolean }, description: 'Solo activos (true) o solo dados de baja (false)' }
 *     responses:
 *       200:
 *         description: Lectores, por apellidos
 *         content:
 *           application/json:
 *             schema: { type: array, items: { $ref: '#/components/schemas/Lector' } }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasLectores.get('/lectores', requiere('bibliotecario'), async (req, res) => {
  const q = texto(req.query.q) || null;
  const enMora = booleano(req.query.en_mora);
  const activo = booleano(req.query.activo);
  if (enMora === null || activo === null) {
    return res.status(400).json({ error: 'en_mora y activo deben ser true o false' });
  }
  const { rows } = await req.db.query(
    `SELECT * FROM lectores
     WHERE ($1::text IS NULL OR documento = $1
            OR nombres || ' ' || apellidos || ' ' || correo ILIKE '%' || $1 || '%')
       AND ($2::boolean IS NULL OR en_mora = $2)
       AND ($3::boolean IS NULL OR activo = $3)
     ORDER BY apellidos, nombres`,
    [q, enMora ?? null, activo ?? null]);
  res.json(rows);
});

/**
 * @openapi
 * /lectores/{documento}:
 *   get:
 *     tags: [Lectores]
 *     summary: Consultar un lector
 *     parameters:
 *       - $ref: '#/components/parameters/Documento'
 *     responses:
 *       200:
 *         description: El lector
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Lector' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLectores.get('/lectores/:documento', requiere('bibliotecario'), async (req, res) => {
  const { rows } = await req.db.query('SELECT * FROM lectores WHERE documento = $1', [req.params.documento]);
  if (rows.length === 0) return res.status(404).json(NO_EXISTE);
  res.json(rows[0]);
});

/**
 * @openapi
 * /lectores/{documento}/prestamos:
 *   get:
 *     tags: [Lectores]
 *     summary: Historial de préstamos de un lector (para el mostrador)
 *     description: Solo bibliotecario. El lector ve el suyo con GET /mis-prestamos, nunca con esta ruta.
 *     parameters:
 *       - $ref: '#/components/parameters/Documento'
 *     responses:
 *       200:
 *         description: Sus préstamos, del más reciente al más antiguo
 *         content:
 *           application/json:
 *             schema: { type: array, items: { $ref: '#/components/schemas/Prestamo' } }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLectores.get('/lectores/:documento/prestamos', requiere('bibliotecario'), async (req, res) => {
  const { rowCount } = await req.db.query('SELECT 1 FROM lectores WHERE documento = $1', [req.params.documento]);
  if (rowCount === 0) return res.status(404).json(NO_EXISTE);
  const { rows } = await req.db.query(
    'SELECT * FROM prestamos_detalle WHERE documento = $1 ORDER BY fecha_prestamo DESC, id_prestamo DESC',
    [req.params.documento]);
  res.json(rows);
});

/**
 * @openapi
 * /lectores:
 *   post:
 *     tags: [Lectores]
 *     summary: Registrar un lector
 *     description: |
 *       Solo bibliotecario. El documento es también el usuario de ingreso y la clave inicial (como en la carga CSV);
 *       se guarda con hash bcrypt. Documento de 6 a 15 dígitos, correo válido y no repetido (sin distinguir mayúsculas),
 *       teléfono opcional de 7 a 15 dígitos.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LectorNuevo' }
 *     responses:
 *       201:
 *         description: Lector registrado (encabezado Location con su URL)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Lector' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 */
rutasLectores.post('/lectores', requiere('bibliotecario'), async (req, res) => {
  const cuerpo = req.body ?? {};
  if (rechazarSiFaltan(res, cuerpo, ['documento', 'nombres', 'apellidos', 'correo'])) return;
  const documento = texto(cuerpo.documento);
  const hash = await hashContrasena(documento);                  // clave inicial = documento
  const { rows } = await req.db.query(
    'SELECT * FROM registrar_lector($1, $2, $3, $4, $5, $6, $7)',
    [documento, texto(cuerpo.nombres), texto(cuerpo.apellidos), texto(cuerpo.correo),
     telefonoLimpio(cuerpo.telefono), hash, req.sesion.usuario]);
  res.status(201).location(`/lectores/${documento}`).json(rows[0]);
});

/**
 * @openapi
 * /lectores/{documento}:
 *   put:
 *     tags: [Lectores]
 *     summary: Modificar los datos de un lector
 *     description: Solo bibliotecario. Reemplaza nombres, apellidos, correo y teléfono. El documento no cambia.
 *     parameters:
 *       - $ref: '#/components/parameters/Documento'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LectorCambios' }
 *     responses:
 *       200:
 *         description: El lector como quedó
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Lector' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 */
rutasLectores.put('/lectores/:documento', requiere('bibliotecario'), async (req, res) => {
  const cuerpo = req.body ?? {};
  if (rechazarSiFaltan(res, cuerpo, ['nombres', 'apellidos', 'correo'])) return;
  const { rows } = await req.db.query(
    'SELECT * FROM actualizar_lector($1, $2, $3, $4, $5)',
    [req.params.documento, texto(cuerpo.nombres), texto(cuerpo.apellidos), texto(cuerpo.correo),
     telefonoLimpio(cuerpo.telefono)]);
  if (rows.length === 0) return res.status(404).json(NO_EXISTE);
  res.json(rows[0]);
});

/**
 * @openapi
 * /lectores/{documento}:
 *   delete:
 *     tags: [Lectores]
 *     summary: Dar de baja un lector
 *     description: |
 *       Solo bibliotecario. La baja es **inactivar**, no borrar: el historial se conserva. Regla del grupo: no se da
 *       de baja a un lector con préstamos abiertos (422). Un lector inactivo no puede iniciar sesión ni recibir préstamos.
 *     parameters:
 *       - $ref: '#/components/parameters/Documento'
 *     responses:
 *       204: { description: Lector dado de baja }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasLectores.delete('/lectores/:documento', requiere('bibliotecario'), async (req, res) => {
  const { rows } = await req.db.query('SELECT * FROM cambiar_estado_lector($1, false)', [req.params.documento]);
  if (rows.length === 0) return res.status(404).json(NO_EXISTE);
  cerrarSesionesDe(rows[0].id_usuario);
  res.status(204).end();
});

/**
 * @openapi
 * /lectores/{documento}:
 *   patch:
 *     tags: [Lectores]
 *     summary: Reactivar (o inactivar) un lector
 *     description: Solo bibliotecario. Cambia solo `activo`; inactivar tiene la misma regla que DELETE.
 *     parameters:
 *       - $ref: '#/components/parameters/Documento'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [activo]
 *             properties:
 *               activo: { type: boolean, example: true }
 *     responses:
 *       200:
 *         description: El lector como quedó
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Lector' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasLectores.patch('/lectores/:documento', requiere('bibliotecario'), async (req, res) => {
  const activo = booleano((req.body ?? {}).activo);
  if (activo === undefined || activo === null) return res.status(400).json({ error: 'activo debe ser true o false' });
  const { rows } = await req.db.query('SELECT * FROM cambiar_estado_lector($1, $2)', [req.params.documento, activo]);
  if (rows.length === 0) return res.status(404).json(NO_EXISTE);
  if (!activo) cerrarSesionesDe(rows[0].id_usuario);
  res.json(rows[0]);
});
