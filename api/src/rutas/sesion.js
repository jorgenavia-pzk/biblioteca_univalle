// rutas/sesion.js — login, logout, sesión actual y cambio de la propia contraseña (todos los perfiles)

import { Router } from 'express';
import {
  iniciarSesion, cerrarSesion, cerrarSesionesDe, verificarCredenciales, hashContrasena, requiere,
} from '../auth.js';
import { pools } from '../db.js';
import { rechazarSiFaltan, texto, LARGO_MINIMO_CONTRASENA } from '../validar.js';

export const rutasSesion = Router();

/**
 * @openapi
 * /login:
 *   post:
 *     tags: [Sesión]
 *     summary: Iniciar sesión
 *     description: |
 *       Verifica usuario y contraseña con bcrypt contra el hash guardado (lo lee la función
 *       `cuenta_para_login` con el rol `g08_autenticador`) y devuelve un token. Si la cuenta no existe,
 *       la contraseña no coincide o la cuenta está inactiva, la respuesta es la misma: 401.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Credenciales' }
 *     responses:
 *       200:
 *         description: Sesión iniciada
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Sesion' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401:
 *         description: Usuario o contraseña incorrectos
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *             example: { error: 'Usuario o contraseña incorrectos' }
 */
rutasSesion.post('/login', async (req, res) => {
  const cuerpo = req.body ?? {};
  if (rechazarSiFaltan(res, cuerpo, ['usuario', 'contrasena'])) return;
  const sesion = await iniciarSesion(texto(cuerpo.usuario), cuerpo.contrasena);
  if (!sesion) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  }
  res.json(sesion);
});

/**
 * @openapi
 * /logout:
 *   post:
 *     tags: [Sesión]
 *     summary: Cerrar la sesión
 *     responses:
 *       204: { description: Sesión cerrada; el token deja de servir }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 */
rutasSesion.post('/logout', requiere(), (req, res) => {
  cerrarSesion(req.token);
  res.status(204).end();
});

/**
 * @openapi
 * /sesion:
 *   get:
 *     tags: [Sesión]
 *     summary: Datos de la sesión actual
 *     description: Sirve a la GUI para saber qué perfil inició sesión y qué menú mostrar.
 *     responses:
 *       200:
 *         description: La sesión
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Sesion' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 */
rutasSesion.get('/sesion', requiere(), (req, res) => {
  res.json(req.sesion);
});

/**
 * @openapi
 * /mi-cuenta/contrasena:
 *   post:
 *     tags: [Sesión]
 *     summary: Cambiar la propia contraseña
 *     description: |
 *       Para cualquier perfil. Los lectores cargados desde el CSV tienen como clave inicial su documento:
 *       esta ruta les permite cambiarla. La contraseña nueva se guarda con hash bcrypt; a la base solo llega el hash.
 *       Al cambiarla se cierran las demás sesiones de la cuenta.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [actual, nueva]
 *             properties:
 *               actual: { type: string, example: '1000000003' }
 *               nueva: { type: string, example: 'mi-clave-nueva-1', description: 'Mínimo 8 caracteres' }
 *     responses:
 *       204: { description: Contraseña cambiada }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       422:
 *         description: La contraseña actual no coincide
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *             example: { error: 'La contraseña actual no coincide' }
 */
rutasSesion.post('/mi-cuenta/contrasena', requiere(), async (req, res) => {
  const cuerpo = req.body ?? {};
  if (rechazarSiFaltan(res, cuerpo, ['actual', 'nueva'])) return;
  if (String(cuerpo.nueva).length < LARGO_MINIMO_CONTRASENA) {
    return res.status(400).json({ error: `La contraseña nueva debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres` });
  }
  const cuenta = await verificarCredenciales(req.sesion.usuario, cuerpo.actual);
  if (!cuenta) {
    return res.status(422).json({ error: 'La contraseña actual no coincide' });
  }
  const hash = await hashContrasena(cuerpo.nueva);
  await pools.autenticador.query('SELECT cambiar_contrasena($1, $2)', [req.sesion.usuario, hash]);
  cerrarSesionesDe(req.sesion.id_usuario, req.token);   // las otras sesiones de la cuenta dejan de servir
  res.status(204).end();
});
