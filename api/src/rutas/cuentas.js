// rutas/cuentas.js — cuentas del personal (solo administrador)
//
// El rol g08_administrador lee usuario con un permiso POR COLUMNA que no incluye password (un SELECT * le falla), y
// crea o desactiva cuentas con las funciones crear_cuenta y actualizar_cuenta (api.sql). Decisión del grupo: crea
// cuentas de BIBLIOTECARIO y de AUDITOR; los lectores los registra el bibliotecario y otro ADMINISTRADOR no se crea
// desde la API. La contraseña se convierte en hash aquí (bcrypt, costo 10); a la base solo llega el hash.

import { Router } from 'express';
import { requiere, hashContrasena, cerrarSesionesDe } from '../auth.js';
import { rechazarSiFaltan, texto, telefonoLimpio, booleano, LARGO_MINIMO_CONTRASENA } from '../validar.js';

export const rutasCuentas = Router();

// Solo columnas con permiso: si se agregara u.password aquí, la base respondería permission denied (403)
const SELECT_CUENTAS = `
  SELECT u.id_usuario, u.username AS usuario, u.documento, u.nombres, u.apellidos, u.correo, u.telefono,
         r.nombre AS perfil, u.activo, c.username AS creado_por
  FROM   usuario u
  JOIN   rol r        ON r.id_rol = u.id_rol
  LEFT JOIN usuario c ON c.id_usuario = u.creado_por`;

const contrasenaCorta = (valor) => String(valor).length < LARGO_MINIMO_CONTRASENA;

/**
 * @openapi
 * /cuentas:
 *   get:
 *     tags: [Cuentas]
 *     summary: Listar cuentas
 *     description: Solo administrador. Por defecto, las del personal (todas menos LECTOR). Nunca incluye el hash.
 *     parameters:
 *       - name: perfil
 *         in: query
 *         schema: { type: string, enum: [LECTOR, BIBLIOTECARIO, ADMINISTRADOR, AUDITOR] }
 *     responses:
 *       200:
 *         description: Cuentas
 *         content:
 *           application/json:
 *             schema: { type: array, items: { $ref: '#/components/schemas/Cuenta' } }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasCuentas.get('/cuentas', requiere('administrador'), async (req, res) => {
  const perfil = texto(req.query.perfil)?.toUpperCase() || null;
  const { rows } = await req.db.query(
    `${SELECT_CUENTAS}
     WHERE CASE WHEN $1::text IS NULL THEN r.nombre <> 'LECTOR' ELSE r.nombre = $1 END
     ORDER BY u.id_usuario`,
    [perfil]);
  res.json(rows);
});

/**
 * @openapi
 * /cuentas/{id}:
 *   get:
 *     tags: [Cuentas]
 *     summary: Consultar una cuenta
 *     parameters:
 *       - $ref: '#/components/parameters/IdCuenta'
 *     responses:
 *       200:
 *         description: La cuenta
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Cuenta' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasCuentas.get('/cuentas/:id', requiere('administrador'), async (req, res) => {
  const { rows } = await req.db.query(`${SELECT_CUENTAS} WHERE u.id_usuario = $1`, [req.params.id]);
  if (rows.length === 0) return res.status(404).json({ error: 'No existe esa cuenta' });
  res.json(rows[0]);
});

/**
 * @openapi
 * /cuentas:
 *   post:
 *     tags: [Cuentas]
 *     summary: Crear una cuenta de bibliotecario o auditor
 *     description: |
 *       Solo administrador. La contraseña (mínimo 8 caracteres) se guarda con hash bcrypt y nunca vuelve en la
 *       respuesta. Queda registrado quién la creó (`creado_por`). Con perfil LECTOR o ADMINISTRADOR la base responde 422.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CuentaNueva' }
 *     responses:
 *       201:
 *         description: Cuenta creada (sin el hash)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Cuenta' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasCuentas.post('/cuentas', requiere('administrador'), async (req, res) => {
  const cuerpo = req.body ?? {};
  if (rechazarSiFaltan(res, cuerpo,
    ['usuario', 'contrasena', 'perfil', 'documento', 'nombres', 'apellidos', 'correo'])) return;
  if (contrasenaCorta(cuerpo.contrasena)) {
    return res.status(400).json({ error: `La contraseña debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres` });
  }
  const hash = await hashContrasena(cuerpo.contrasena);
  const { rows } = await req.db.query(
    'SELECT * FROM crear_cuenta($1, $2, $3, $4, $5, $6, $7, $8, $9)',
    [texto(cuerpo.documento), texto(cuerpo.nombres), texto(cuerpo.apellidos), texto(cuerpo.correo),
     telefonoLimpio(cuerpo.telefono), texto(cuerpo.usuario), hash, texto(cuerpo.perfil), req.sesion.usuario]);
  res.status(201).location(`/cuentas/${rows[0].id_usuario}`).json(rows[0]);
});

/**
 * @openapi
 * /cuentas/{id}:
 *   patch:
 *     tags: [Cuentas]
 *     summary: Desactivar, reactivar o cambiar la contraseña de una cuenta del personal
 *     description: |
 *       Solo administrador, y solo cuentas de BIBLIOTECARIO o AUDITOR (con otra cuenta, 404). Al desactivar una
 *       cuenta, sus sesiones abiertas dejan de servir.
 *     parameters:
 *       - $ref: '#/components/parameters/IdCuenta'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               activo: { type: boolean, example: false }
 *               contrasena: { type: string, description: 'Contraseña nueva (mínimo 8 caracteres)' }
 *     responses:
 *       200:
 *         description: La cuenta como quedó
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Cuenta' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasCuentas.patch('/cuentas/:id', requiere('administrador'), async (req, res) => {
  const cuerpo = req.body ?? {};
  const activo = booleano(cuerpo.activo ?? cuerpo.activa);       // se acepta también "activa"
  if (activo === null) return res.status(400).json({ error: 'activo debe ser true o false' });
  const nueva = cuerpo.contrasena;
  if (activo === undefined && (nueva === undefined || nueva === null)) {
    return res.status(400).json({ error: 'Envíe activo, contrasena o ambos' });
  }
  if (nueva !== undefined && nueva !== null && contrasenaCorta(nueva)) {
    return res.status(400).json({ error: `La contraseña debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres` });
  }
  const hash = nueva === undefined || nueva === null ? null : await hashContrasena(nueva);

  const { rows } = await req.db.query(
    'SELECT * FROM actualizar_cuenta($1, $2, $3)', [req.params.id, activo ?? null, hash]);
  if (rows.length === 0) {
    return res.status(404).json({ error: 'No existe una cuenta de bibliotecario o auditor con ese id' });
  }
  if (activo === false || hash) cerrarSesionesDe(rows[0].id_usuario);
  res.json(rows[0]);
});
