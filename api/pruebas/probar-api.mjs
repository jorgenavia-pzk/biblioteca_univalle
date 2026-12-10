// probar-api.mjs — batería de pruebas de la API (evidencia del Hito 5)
//
// Para cada perfil, peticiones que deben pasar y peticiones que deben fallar con 400, 401, 403, 404, 409 o 422.
// Uso, con la API arriba y la base con los datos de prueba (README, sección "API REST"):
//   docker compose exec api npm test                  (dentro del contenedor)
//   npm test                                          (en la carpeta api/, con la API en localhost:3000)
//   API_URL=http://localhost:3000 node pruebas/probar-api.mjs
//
// Crea datos con un sufijo único (un lector, un libro, una cuenta, un préstamo que luego se devuelve), así que se
// puede correr varias veces. Para dejar los préstamos y los reportes como al principio, al terminar se vuelve a correr
// datos-prueba.sql (borra los préstamos registrados por la cuenta "bibliotecario").

const API = process.env.API_URL ?? 'http://localhost:3000';
const SUFIJO = String(Date.now()).slice(-8);                 // único en cada corrida
const CLAVE_PRUEBA = 'Prueba2026*';

let pasaron = 0;
const fallaron = [];

async function pedir(metodo, ruta, { token, cuerpo, crudo } = {}) {
  const encabezados = {};
  if (token) encabezados.Authorization = `Bearer ${token}`;
  if (cuerpo !== undefined || crudo !== undefined) encabezados['Content-Type'] = 'application/json';
  const respuesta = await fetch(API + ruta, {
    method: metodo,
    headers: encabezados,
    body: crudo ?? (cuerpo === undefined ? undefined : JSON.stringify(cuerpo)),
  });
  const textoRespuesta = await respuesta.text();
  let datos = null;
  try { datos = textoRespuesta ? JSON.parse(textoRespuesta) : null; } catch { datos = textoRespuesta; }
  return { estado: respuesta.status, datos, encabezados: respuesta.headers };
}

// Ejecuta un caso: compara el código HTTP y, si se da, una condición sobre la respuesta
async function caso(nombre, esperado, metodo, ruta, opciones = {}, condicion) {
  const r = await pedir(metodo, ruta, opciones);
  let ok = r.estado === esperado;
  let nota = '';
  if (ok && condicion) {
    try {
      const resultado = condicion(r.datos, r);
      if (resultado !== true) { ok = false; nota = typeof resultado === 'string' ? resultado : 'no cumple la condición'; }
    } catch (err) { ok = false; nota = err.message; }
  }
  const resumen = r.datos && typeof r.datos === 'object' && !Array.isArray(r.datos) && r.datos.error
    ? ` · ${r.datos.error}`
    : Array.isArray(r.datos) ? ` · ${r.datos.length} fila(s)` : '';
  if (ok) {
    pasaron++;
    console.log(`  ✔ ${String(r.estado).padEnd(3)} ${metodo.padEnd(6)} ${ruta}  ${nombre}${resumen}`);
  } else {
    fallaron.push(nombre);
    console.log(`  ✘ ${String(r.estado).padEnd(3)} ${metodo.padEnd(6)} ${ruta}  ${nombre} (esperado ${esperado}${nota ? `; ${nota}` : ''})${resumen}`);
  }
  return r;
}

async function login(usuario, contrasena) {
  const r = await pedir('POST', '/login', { cuerpo: { usuario, contrasena } });
  if (r.estado !== 200) throw new Error(`No se pudo iniciar sesión como ${usuario}: ${r.estado} ${JSON.stringify(r.datos)}`);
  return r.datos.token;
}

const titulo = (t) => console.log(`\n${t}`);

// ---------------------------------------------------------------------------------------------------------------
titulo('Sesión y seguridad general');
await caso('sin token → 401', 401, 'GET', '/libros');
await caso('token inventado → 401', 401, 'GET', '/libros', { token: 'no-existe' });
await caso('contraseña equivocada → 401', 401, 'POST', '/login', { cuerpo: { usuario: 'bibliotecario', contrasena: 'otra' } });
await caso('usuario que no existe → 401 con el mismo mensaje', 401, 'POST', '/login',
  { cuerpo: { usuario: 'no-existe', contrasena: 'otra' } }, (d) => d.error === 'Usuario o contraseña incorrectos');
await caso('login sin contraseña → 400', 400, 'POST', '/login', { cuerpo: { usuario: 'bibliotecario' } });
await caso('cuerpo que no es JSON → 400', 400, 'POST', '/login', { crudo: '{usuario: bibliotecario' });
await caso('login bibliotecario → 200', 200, 'POST', '/login',
  { cuerpo: { usuario: 'bibliotecario', contrasena: CLAVE_PRUEBA } }, (d) => d.perfil === 'bibliotecario' && !!d.token);
await caso('ruta que no existe → 404', 404, 'GET', '/no-existe');
await caso('documento OpenAPI → 200', 200, 'GET', '/openapi.json', {},
  (d) => Object.keys(d.paths).length >= 15 || `solo ${Object.keys(d.paths).length} rutas documentadas`);

const tBiblio = await login('bibliotecario', CLAVE_PRUEBA);
const tAdmin = await login('administrador', CLAVE_PRUEBA);
const tAuditor = await login('auditor', CLAVE_PRUEBA);
const tValentina = await login('1000000003', '1000000003');     // lectora: usuario y clave inicial = documento

await caso('GET /sesion de la lectora', 200, 'GET', '/sesion', { token: tValentina },
  (d) => d.perfil === 'lector' && d.documento === '1000000003');

// ---------------------------------------------------------------------------------------------------------------
titulo('Lector (Valentina, 1000000003)');
await caso('catálogo: 32 libros activos', 200, 'GET', '/libros', { token: tValentina }, (d) => d.length >= 32);
await caso('buscar "borges": Ficciones y El Aleph', 200, 'GET', '/libros?q=borges', { token: tValentina },
  (d) => d.length === 2);
await caso('consultar Ficciones', 200, 'GET', '/libros/9780000000007', { token: tValentina },
  (d) => d.titulo === 'Ficciones' && d.copias === undefined);
await caso('libro que no existe → 404', 404, 'GET', '/libros/9780000000099', { token: tValentina });
await caso('su historial: 3 préstamos, 1 en mora de 16 días', 200, 'GET', '/mis-prestamos', { token: tValentina },
  (d) => d.length === 3 && d.some((p) => p.estado === 'EN MORA' && p.dias_mora === 16));
await caso('inyección SQL en la búsqueda: no devuelve nada', 200, 'GET',
  `/libros?q=${encodeURIComponent("' OR true --")}`, { token: tValentina }, (d) => d.length === 0);
await caso('crear un libro → 403', 403, 'POST', '/libros', { token: tValentina, cuerpo: {} });
await caso('ver préstamos de todos → 403', 403, 'GET', '/prestamos', { token: tValentina });
await caso('historial de otro lector por URL → 403', 403, 'GET', '/lectores/1000000004/prestamos', { token: tValentina });
await caso('reporte de morosos → 403', 403, 'GET', '/reportes/morosos', { token: tValentina });

// ---------------------------------------------------------------------------------------------------------------
titulo('Bibliotecario: lectores');
const doc = `7${SUFIJO}`;                                     // documento nuevo, 9 dígitos
const correo = `lector${SUFIJO}@correo-ejemplo.edu.co`;
await caso('lectores en mora: Valentina, Juan David y Camila', 200, 'GET', '/lectores?en_mora=true', { token: tBiblio },
  (d) => d.length === 3);
await caso('registrar un lector → 201', 201, 'POST', '/lectores',
  { token: tBiblio, cuerpo: { documento: doc, nombres: 'Laura', apellidos: 'Ríos Mejía', correo, telefono: '(300) 100-0099' } },
  (d, r) => d.documento === doc && d.telefono === '3001000099' && r.encabezados.get('location') === `/lectores/${doc}`);
await caso('mismo correo con mayúsculas → 409', 409, 'POST', '/lectores',
  { token: tBiblio, cuerpo: { documento: `8${SUFIJO}`, nombres: 'Otra', apellidos: 'Persona', correo: correo.toUpperCase() } });
await caso('mismo documento → 409', 409, 'POST', '/lectores',
  { token: tBiblio, cuerpo: { documento: doc, nombres: 'Otra', apellidos: 'Persona', correo: `otro${SUFIJO}@correo-ejemplo.edu.co` } });
await caso('correo sin @ → 400', 400, 'POST', '/lectores',
  { token: tBiblio, cuerpo: { documento: `9${SUFIJO}`, nombres: 'Otra', apellidos: 'Persona', correo: 'sin-arroba' } });
await caso('documento de 3 dígitos → 400', 400, 'POST', '/lectores',
  { token: tBiblio, cuerpo: { documento: '123', nombres: 'Otra', apellidos: 'Persona', correo: `x${SUFIJO}@correo-ejemplo.edu.co` } });
await caso('faltan los nombres → 400', 400, 'POST', '/lectores',
  { token: tBiblio, cuerpo: { documento: `6${SUFIJO}`, apellidos: 'Persona', correo: `y${SUFIJO}@correo-ejemplo.edu.co` } });
await caso('modificar el lector → 200', 200, 'PUT', `/lectores/${doc}`,
  { token: tBiblio, cuerpo: { nombres: 'Laura Sofía', apellidos: 'Ríos Mejía', correo, telefono: '3001000098' } },
  (d) => d.nombres === 'Laura Sofía');
await caso('modificar un documento que no es de un lector → 404', 404, 'PUT', '/lectores/3000000002',
  { token: tBiblio, cuerpo: { nombres: 'X', apellidos: 'Y', correo: 'x@y.co' } });

const tLaura = await login(doc, doc);                           // el lector nuevo entra con su documento
await caso('el lector nuevo ve su historial vacío', 200, 'GET', '/mis-prestamos', { token: tLaura }, (d) => d.length === 0);

// ---------------------------------------------------------------------------------------------------------------
titulo('Bibliotecario: préstamos y devoluciones (procedimientos y trigger del Hito 4)');
const prestamo = await caso('prestar Harry Potter al lector nuevo → 201', 201, 'POST', '/prestamos',
  { token: tBiblio, cuerpo: { documento: doc, isbn: '978-0000000032' } },
  (d, r) => d.estado === 'ABIERTO' && d.registrado_por === 'bibliotecario' && r.encabezados.get('location') === `/prestamos/${d.id_prestamo}`);
const idPrestamo = prestamo.datos?.id_prestamo;
await caso('Camila está en mora → 422 (trigger)', 422, 'POST', '/prestamos',
  { token: tBiblio, cuerpo: { documento: '1000000005', isbn: '9780000000009' } }, (d) => /mora/.test(d.error));
await caso('Juan David: en mora y con 3 abiertos → 422 (trigger)', 422, 'POST', '/prestamos',
  { token: tBiblio, cuerpo: { documento: '1000000004', isbn: '9780000000009' } });
await caso('libro que no existe → 422 (procedimiento)', 422, 'POST', '/prestamos',
  { token: tBiblio, cuerpo: { documento: doc, isbn: '9780000000099' } });
await caso('falta el ISBN → 400', 400, 'POST', '/prestamos', { token: tBiblio, cuerpo: { documento: doc } });
await caso('dar de baja al lector con un préstamo abierto → 422', 422, 'DELETE', `/lectores/${doc}`, { token: tBiblio });
await caso('préstamos abiertos del lector nuevo: 1', 200, 'GET', `/prestamos?abiertos=true&documento=${doc}`, { token: tBiblio },
  (d) => d.length === 1);
await caso('consultar el préstamo', 200, 'GET', `/prestamos/${idPrestamo}`, { token: tBiblio }, (d) => d.id_prestamo === idPrestamo);
await caso('registrar la devolución → 200', 200, 'POST', `/prestamos/${idPrestamo}/devolucion`, { token: tBiblio },
  (d) => d.estado === 'DEVUELTO' && d.dias_retraso === 0 && d.recibido_por === 'bibliotecario');
await caso('devolverlo otra vez → 422', 422, 'POST', `/prestamos/${idPrestamo}/devolucion`, { token: tBiblio },
  (d) => /ya fue devuelto/.test(d.error));
await caso('id que no es un número → 400', 400, 'POST', '/prestamos/abc/devolucion', { token: tBiblio });
await caso('préstamo que no existe → 404', 404, 'POST', '/prestamos/999999/devolucion', { token: tBiblio });
await caso('el lector ve el préstamo devuelto en su historial', 200, 'GET', '/mis-prestamos', { token: tLaura },
  (d) => d.length === 1 && d[0].estado === 'DEVUELTO');
await caso('dar de baja al lector (ya sin préstamos) → 204', 204, 'DELETE', `/lectores/${doc}`, { token: tBiblio });
await caso('al darlo de baja, su sesión deja de servir → 401', 401, 'GET', '/mis-prestamos', { token: tLaura });
await caso('un lector inactivo no inicia sesión → 401', 401, 'POST', '/login', { cuerpo: { usuario: doc, contrasena: doc } });
await caso('un lector inactivo no recibe préstamos → 422 (trigger)', 422, 'POST', '/prestamos',
  { token: tBiblio, cuerpo: { documento: doc, isbn: '9780000000032' } }, (d) => /inactivo/.test(d.error));
await caso('reactivar al lector → 200', 200, 'PATCH', `/lectores/${doc}`, { token: tBiblio, cuerpo: { activo: true } },
  (d) => d.activo === true);

// ---------------------------------------------------------------------------------------------------------------
titulo('Bibliotecario: libros y copias');
const isbn = `97895${SUFIJO}`;                                  // 13 dígitos, nuevo en cada corrida
await caso('agregar un libro con 2 copias → 201', 201, 'POST', '/libros',
  { token: tBiblio, cuerpo: { isbn, titulo: 'El coronel no tiene quien le escriba', categoria: 'novela', anio_publicacion: 1961, autores: ['Gabriel García Márquez'], copias: 2 } },
  (d) => d.total_copias === 2 && d.disponibles === 2 && d.categoria === 'Novela' && d.copias.length === 2);
await caso('el mismo ISBN otra vez → 409', 409, 'POST', '/libros',
  { token: tBiblio, cuerpo: { isbn, titulo: 'Repetido', categoria: 'Novela', anio_publicacion: 1961, autores: ['X'] } });
await caso('ISBN de 10 dígitos → 400', 400, 'POST', '/libros',
  { token: tBiblio, cuerpo: { isbn: '9789580000', titulo: 'Corto', categoria: 'Novela', anio_publicacion: 1961, autores: ['X'] } },
  (d) => /13 dígitos/.test(d.error));
await caso('sin autores → 400', 400, 'POST', '/libros',
  { token: tBiblio, cuerpo: { isbn: `97896${SUFIJO}`, titulo: 'Sin autor', categoria: 'Novela', anio_publicacion: 1961, autores: [] } });
await caso('año en el futuro → 400', 400, 'POST', '/libros',
  { token: tBiblio, cuerpo: { isbn: `97897${SUFIJO}`, titulo: 'Futuro', categoria: 'Novela', anio_publicacion: 2999, autores: ['X'] } });
await caso('modificar el libro (otro autor) → 200', 200, 'PUT', `/libros/${isbn}`,
  { token: tBiblio, cuerpo: { titulo: 'El coronel no tiene quien le escriba', categoria: 'Novela', anio_publicacion: 1961, autores: ['Gabriel García Márquez', 'Autor Invitado'] } },
  (d) => d.autores === 'Autor Invitado, Gabriel García Márquez');
await caso('agregar 1 copia → 201 (copia número 3)', 201, 'POST', `/libros/${isbn}/ejemplares`,
  { token: tBiblio, cuerpo: { cantidad: 1 } }, (d) => d.length === 1 && d[0].numero_copia === 3);
await caso('marcar la copia 1 como DANADO → 200', 200, 'PATCH', `/libros/${isbn}/ejemplares/1`,
  { token: tBiblio, cuerpo: { condicion: 'DANADO' } }, (d) => d.situacion === 'DANADO');
await caso('condición que no existe → 400', 400, 'PATCH', `/libros/${isbn}/ejemplares/1`,
  { token: tBiblio, cuerpo: { condicion: 'ROTO' } });
await caso('el bibliotecario ve las copias y su situación', 200, 'GET', `/libros/${isbn}`, { token: tBiblio },
  (d) => d.total_copias === 3 && d.disponibles === 2);
await caso('dar de baja el libro → 204', 204, 'DELETE', `/libros/${isbn}`, { token: tBiblio });
await caso('el lector ya no lo ve → 404', 404, 'GET', `/libros/${isbn}`, { token: tValentina });
await caso('un libro inactivo no se presta → 422 (procedimiento)', 422, 'POST', '/prestamos',
  { token: tBiblio, cuerpo: { documento: doc, isbn } }, (d) => /inactivo/.test(d.error));
await caso('libro que no existe → 404', 404, 'DELETE', '/libros/9780000000099', { token: tBiblio });
await caso('los reportes no son del bibliotecario → 403', 403, 'GET', '/reportes/morosos', { token: tBiblio });
await caso('las cuentas no son del bibliotecario → 403', 403, 'GET', '/cuentas', { token: tBiblio });

// ---------------------------------------------------------------------------------------------------------------
titulo('Administrador: cuentas del personal');
const usuarioNuevo = `pedro${SUFIJO}`;
const datosCuenta = {
  usuario: usuarioNuevo, perfil: 'BIBLIOTECARIO', documento: `5${SUFIJO}`, nombres: 'Pedro', apellidos: 'Pérez Gil',
  correo: `pedro${SUFIJO}@correo-ejemplo.edu.co`, telefono: '3003000010',
};
await caso('listar las cuentas del personal (sin hash)', 200, 'GET', '/cuentas', { token: tAdmin },
  (d) => d.length >= 3 && d.every((c) => c.perfil !== 'LECTOR' && !('password' in c) && !('hash' in c)));
await caso('contraseña de menos de 8 caracteres → 400', 400, 'POST', '/cuentas',
  { token: tAdmin, cuerpo: { ...datosCuenta, contrasena: 'corta' } });
await caso('crear un ADMINISTRADOR → 422 (regla de la base)', 422, 'POST', '/cuentas',
  { token: tAdmin, cuerpo: { ...datosCuenta, perfil: 'ADMINISTRADOR', contrasena: 'pedro-segura-1' } });
const cuenta = await caso('crear una cuenta de bibliotecario → 201, sin el hash', 201, 'POST', '/cuentas',
  { token: tAdmin, cuerpo: { ...datosCuenta, contrasena: 'pedro-segura-1' } },
  (d) => d.perfil === 'BIBLIOTECARIO' && d.creado_por === 'administrador' && !('password' in d) && !('hash' in d));
await caso('el mismo usuario otra vez → 409', 409, 'POST', '/cuentas',
  { token: tAdmin, cuerpo: { ...datosCuenta, documento: `4${SUFIJO}`, correo: `otro.pedro${SUFIJO}@correo-ejemplo.edu.co`, contrasena: 'pedro-segura-1' } });
await caso('la cuenta nueva inicia sesión → 200', 200, 'POST', '/login',
  { cuerpo: { usuario: usuarioNuevo, contrasena: 'pedro-segura-1' } }, (d) => d.perfil === 'bibliotecario');

const tPedro = await login(usuarioNuevo, 'pedro-segura-1');
await caso('cambiar la propia contraseña con la actual equivocada → 422', 422, 'POST', '/mi-cuenta/contrasena',
  { token: tPedro, cuerpo: { actual: 'no-es', nueva: 'pedro-nueva-22' } });
await caso('cambiar la propia contraseña → 204', 204, 'POST', '/mi-cuenta/contrasena',
  { token: tPedro, cuerpo: { actual: 'pedro-segura-1', nueva: 'pedro-nueva-22' } });
await caso('la contraseña anterior ya no sirve → 401', 401, 'POST', '/login',
  { cuerpo: { usuario: usuarioNuevo, contrasena: 'pedro-segura-1' } });
await caso('desactivar la cuenta → 200', 200, 'PATCH', `/cuentas/${cuenta.datos?.id_usuario}`,
  { token: tAdmin, cuerpo: { activo: false } }, (d) => d.activo === false);
await caso('su sesión deja de servir → 401', 401, 'GET', '/sesion', { token: tPedro });
await caso('la cuenta desactivada no inicia sesión → 401', 401, 'POST', '/login',
  { cuerpo: { usuario: usuarioNuevo, contrasena: 'pedro-nueva-22' } });
await caso('PATCH a una cuenta de lectora (id 1) → 404', 404, 'PATCH', '/cuentas/1', { token: tAdmin, cuerpo: { activo: false } });
await caso('PATCH sin datos → 400', 400, 'PATCH', `/cuentas/${cuenta.datos?.id_usuario}`, { token: tAdmin, cuerpo: {} });
await caso('el administrador no presta libros → 403', 403, 'POST', '/prestamos',
  { token: tAdmin, cuerpo: { documento: '1000000006', isbn: '9780000000008' } });

// ---------------------------------------------------------------------------------------------------------------
titulo('Auditor: reportes');
await caso('lista de reportes: 4', 200, 'GET', '/reportes', { token: tAuditor }, (d) => d.length === 4);
await caso('reporte 1: libros más prestados', 200, 'GET', '/reportes/libros-mas-prestados', { token: tAuditor },
  (d) => d.length >= 20);
await caso('reporte 2: Mariana y Santiago con 3', 200, 'GET', '/reportes/lectores-que-mas-leen', { token: tAuditor },
  (d) => d.length === 2 && d.every((l) => l.libros_leidos === 3));
await caso('reporte 3: 3 morosos', 200, 'GET', '/reportes/morosos', { token: tAuditor }, (d) => d.length === 3);
await caso('reporte 4: 4 préstamos en mora (26, 16, 6 y 2 días)', 200, 'GET', '/reportes/prestamos-en-mora', { token: tAuditor },
  (d) => d.map((p) => p.dias_mora).join(',') === '26,16,6,2');
await caso('reporte que no existe → 404', 404, 'GET', '/reportes/libros', { token: tAuditor });
await caso('nombre de vista inventado → 404 (lista blanca)', 404, 'GET', `/reportes/${encodeURIComponent('usuario; DROP TABLE libro')}`, { token: tAuditor });
await caso('el auditor no modifica libros → 403', 403, 'PUT', '/libros/9780000000007', { token: tAuditor, cuerpo: {} });
await caso('el auditor no ve lectores → 403', 403, 'GET', '/lectores', { token: tAuditor });

// ---------------------------------------------------------------------------------------------------------------
titulo('Cierre de sesión');
await caso('logout → 204', 204, 'POST', '/logout', { token: tAuditor });
await caso('el token cerrado ya no sirve → 401', 401, 'GET', '/reportes', { token: tAuditor });

console.log(`\nResultado: ${pasaron} pasaron, ${fallaron.length} fallaron.`);
if (fallaron.length > 0) {
  console.log('Fallaron:\n' + fallaron.map((f) => `  - ${f}`).join('\n'));
  process.exitCode = 1;
}
console.log('Para dejar los préstamos y reportes como al principio: correr otra vez datos-prueba.sql.');
