// auth.js — login con bcrypt, sesiones con token y control de perfil por ruta (S24, sección 9)
//
// 1. POST /login: con el pool del AUTENTICADOR se llama cuenta_para_login(usuario), que devuelve el hash y el perfil.
// 2. bcrypt.compare(contraseña, hash). Si la cuenta no existe, la clave no coincide o la cuenta está inactiva, la
//    respuesta es la misma (401, mismo mensaje), para no revelar qué usuarios existen.
// 3. Si coincide, se genera un token al azar y se guarda en memoria con el perfil. La GUI lo manda en cada petición:
//    Authorization: Bearer <token>.
// 4. requiere(...perfiles) responde 401 sin sesión, 403 si el perfil no puede usar la ruta, y deja en req.db el pool
//    del rol de PostgreSQL de ese perfil. Son dos capas: la API decide qué perfil usa cada ruta y la base decide qué
//    puede hacer cada rol; si una ruta se programa mal, la base responde "permission denied" (403).
//
// Los hashes de la base son bcrypt ($2a$10$..., de crypt(..., gen_salt('bf', 10)) en las cargas del Hito 2, o de
// bcryptjs en la API): bcrypt.compare los verifica igual. El proyecto no pide JWT ni expiración (sección 6.3 del
// documento): las sesiones se pierden si el servidor se reinicia.

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pools } from './db.js';

export const COSTO_BCRYPT = 10;

// Hash que no corresponde a ninguna clave: se compara contra él cuando la cuenta no existe, para que esa respuesta
// tarde lo mismo que una clave equivocada (si no, el tiempo de respuesta revelaría qué usuarios existen).
const HASH_FALSO = '$2a$10$phdWNtnBASkz/g6DMBeBE.txRHhb4nA18I/BZHSyO4IGds8JqorXe';

// La columna rol.nombre (LECTOR, ...) → la clave del pool en db.js (lector, ...)
const PERFIL = { LECTOR: 'lector', BIBLIOTECARIO: 'bibliotecario', ADMINISTRADOR: 'administrador', AUDITOR: 'auditor' };

const sesiones = new Map();            // token → { id_usuario, usuario, nombre, perfil, documento }

// Devuelve la cuenta si usuario y contraseña coinciden y está activa; si no, null
export async function verificarCredenciales(usuario, contrasena) {
  const { rows } = await pools.autenticador.query('SELECT * FROM cuenta_para_login($1)', [usuario]);
  const cuenta = rows[0];
  const coincide = await bcrypt.compare(String(contrasena), cuenta?.hash ?? HASH_FALSO);
  return cuenta && coincide && cuenta.activo ? cuenta : null;
}

export async function iniciarSesion(usuario, contrasena) {
  const cuenta = await verificarCredenciales(usuario, contrasena);
  if (!cuenta) return null;
  const token = crypto.randomBytes(32).toString('hex');
  const sesion = {
    id_usuario: cuenta.id_usuario,
    usuario: cuenta.usuario,
    nombre: cuenta.nombre,
    perfil: PERFIL[cuenta.perfil],
    documento: cuenta.documento,
  };
  sesiones.set(token, sesion);
  return { token, ...sesion };
}

export function cerrarSesion(token) {
  sesiones.delete(token);
}

// Al desactivar una cuenta (o cambiarle la contraseña), sus sesiones abiertas dejan de servir de inmediato.
// "excepto": un token que se conserva (el de quien acaba de cambiar su propia contraseña).
export function cerrarSesionesDe(idUsuario, excepto = null) {
  for (const [token, sesion] of sesiones) {
    if (sesion.id_usuario === idUsuario && token !== excepto) sesiones.delete(token);
  }
}

export function hashContrasena(contrasena) {
  return bcrypt.hash(String(contrasena), COSTO_BCRYPT);
}

// Middleware: requiere()           → cualquier sesión válida
//             requiere('lector')   → solo ese perfil (o varios: requiere('lector', 'bibliotecario'))
export function requiere(...perfiles) {
  return (req, res, next) => {
    const [tipo, token] = (req.get('authorization') ?? '').split(' ');
    const sesion = tipo === 'Bearer' && token ? sesiones.get(token) : undefined;
    if (!sesion) {
      return res.status(401).json({ error: 'Debe iniciar sesión (encabezado Authorization: Bearer <token>)' });
    }
    if (perfiles.length > 0 && !perfiles.includes(sesion.perfil)) {
      return res.status(403).json({ error: `El perfil ${sesion.perfil} no puede usar esta ruta` });
    }
    req.sesion = sesion;
    req.token = token;
    req.db = pools[sesion.perfil];     // el pool del rol de PostgreSQL de este perfil
    next();
  };
}
