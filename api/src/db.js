// db.js — conexión a PostgreSQL: un pool por perfil, cada uno con su propio rol (S24, secciones 8.1 y 8.2)
//
// Ningún pool se conecta como "curso" (el superusuario): si una ruta tiene un error o alguien encuentra una inyección
// SQL, el daño queda limitado a lo que el rol de ese perfil puede hacer (roles.sql). Al arrancar, verificarRoles()
// comprueba que ningún pool sea superusuario y lo muestra en el log.
//
// Variables de entorno (todas opcionales; los valores por defecto son los de desarrollo de roles.sql):
//   PGHOST, PGPORT, PGDATABASE                  servidor (por defecto localhost:5433/curso, el contenedor del proyecto)
//   DB_CLAVE_LECTOR, DB_CLAVE_BIBLIOTECARIO, DB_CLAVE_ADMINISTRADOR, DB_CLAVE_AUDITOR, DB_CLAVE_AUTENTICADOR
// Se escriben user y password explícitos a propósito: si faltaran, pg usaría PGUSER/PGPASSWORD del entorno, que en el
// contenedor node del curso son curso/curso, y la API entraría como superusuario sin avisar.

import pg from 'pg';

// Fechas (tipo date, OID 1082) como texto 'AAAA-MM-DD': por defecto pg las convierte a Date de JavaScript a la
// medianoche local, y al pasar a JSON se corren un día por la zona horaria.
pg.types.setTypeParser(1082, (valor) => valor);
// count(*) devuelve bigint (OID 20), que pg entrega como texto. Los conteos de la biblioteca caben en un Number.
pg.types.setTypeParser(20, (valor) => Number(valor));

const servidor = {
  host: process.env.PGHOST ?? 'localhost',
  port: Number(process.env.PGPORT ?? 5433),
  database: process.env.PGDATABASE ?? 'curso',
  options: '-c search_path=biblioteca,public',     // como SET search_path en psql
  max: 5,
};

function pool(user, password) {
  const p = new pg.Pool({ ...servidor, user, password });
  // Si la base se reinicia, una conexión inactiva del pool falla: sin este manejador, Node se detendría.
  p.on('error', (err) => console.error(`Conexión inactiva de ${user} perdida: ${err.message}`));
  return p;
}

// El nombre de cada clave es el perfil de la sesión (auth.js); req.db queda apuntando al pool del perfil.
export const pools = {
  autenticador:  pool('g08_autenticador',  process.env.DB_CLAVE_AUTENTICADOR  ?? 'autenticador-g08-2026'),
  lector:        pool('g08_lector',        process.env.DB_CLAVE_LECTOR        ?? 'lector-g08-2026'),
  bibliotecario: pool('g08_bibliotecario', process.env.DB_CLAVE_BIBLIOTECARIO ?? 'bibliotecario-g08-2026'),
  administrador: pool('g08_administrador', process.env.DB_CLAVE_ADMINISTRADOR ?? 'administrador-g08-2026'),
  auditor:       pool('g08_auditor',       process.env.DB_CLAVE_AUDITOR       ?? 'auditor-g08-2026'),
};

// Al arrancar: cada pool se conecta, dice con qué rol entró y se detiene todo si alguno es superusuario.
export async function verificarRoles() {
  console.log(`Base de datos: ${servidor.host}:${servidor.port}/${servidor.database}`);
  for (const [perfil, p] of Object.entries(pools)) {
    const { rows } = await p.query(
      'SELECT current_user AS rol, rolsuper FROM pg_roles WHERE rolname = current_user');
    const { rol, rolsuper } = rows[0];
    console.log(`  ${perfil.padEnd(13)} → ${rol} (superusuario: ${rolsuper ? 'SÍ' : 'no'})`);
    if (rolsuper) {
      throw new Error(`El perfil ${perfil} se conecta con un superusuario (${rol}). Revise roles.sql y db.js.`);
    }
  }
  // Si alguien volvió a correr programacion.sql, los procedimientos del Hito 4 vuelven a SECURITY INVOKER y el
  // bibliotecario ya no puede prestar (no tiene INSERT sobre prestamo). Se avisa al arrancar.
  const { rows } = await pools.bibliotecario.query(
    `SELECT proname FROM pg_proc
     WHERE  pronamespace = 'biblioteca'::regnamespace
       AND  proname IN ('registrar_prestamo', 'registrar_devolucion') AND NOT prosecdef`);
  if (rows.length > 0) {
    console.warn(`  ¡OJO! ${rows.map((r) => r.proname).join(' y ')} no son SECURITY DEFINER: ` +
                 'vuelva a correr roles.sql (se corrió programacion.sql después).');
  }
}

// Varias sentencias que deben pasar todas o ninguna, por UNA sola conexión del pool (S24, sección 8.3).
// Con pool.query cada consulta puede ir por una conexión distinta, y un BEGIN en una y un COMMIT en otra
// no forman una transacción.
export async function enTransaccion(poolDelPerfil, trabajo) {
  const cliente = await poolDelPerfil.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (err) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    cliente.release();                 // devolver la conexión al pool, siempre
  }
}

export async function cerrarPools() {
  await Promise.all(Object.values(pools).map((p) => p.end()));
}
