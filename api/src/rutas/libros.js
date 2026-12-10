// rutas/libros.js — catálogo (lector y bibliotecario) y gestión de libros y copias (bibliotecario)
//
// El lector lee la vista catalogo (solo libros activos). El bibliotecario además escribe en libro, categoria, autor,
// libro_autor y ejemplar (roles.sql). Un libro nuevo toca cinco tablas, así que se crea en UNA transacción por una
// sola conexión (enTransaccion): o queda completo o no queda nada.

import { Router } from 'express';
import { requiere } from '../auth.js';
import { enTransaccion } from '../db.js';
import {
  rechazarSiFaltan, texto, isbnLimpio, entero, booleano, listaAutores,
} from '../validar.js';

export const rutasLibros = Router();

const CONDICIONES = ['BUENO', 'DANADO', 'PERDIDO'];
const ANIO_ACTUAL = () => new Date().getFullYear();

// Valida el cuerpo de un libro (POST y PUT). Devuelve un mensaje de error o null.
function problemaLibro(cuerpo, autores) {
  if (entero(cuerpo.anio_publicacion, 1450, ANIO_ACTUAL()) === null) {
    return `El año de publicación debe ser un número entre 1450 y ${ANIO_ACTUAL()} (un libro del catálogo ya está publicado)`;
  }
  if (autores.length === 0) {
    return 'El libro debe tener al menos un autor';
  }
  return null;
}

// Categoría por nombre (sin distinguir mayúsculas); si no existe, se crea. Devuelve su id.
async function idCategoria(cliente, nombre) {
  await cliente.query('INSERT INTO categoria (nombre) VALUES ($1) ON CONFLICT DO NOTHING', [nombre]);
  const { rows } = await cliente.query(
    'SELECT id_categoria FROM categoria WHERE lower(nombre) = lower($1)', [nombre]);
  return rows[0].id_categoria;
}

// Enlaza los autores al libro; los que no existen se crean
async function enlazarAutores(cliente, idLibro, autores) {
  for (const nombre of autores) {
    await cliente.query('INSERT INTO autor (nombre) VALUES ($1) ON CONFLICT DO NOTHING', [nombre]);
    await cliente.query(
      `INSERT INTO libro_autor (id_libro, id_autor)
       SELECT $1, id_autor FROM autor WHERE nombre = $2
       ON CONFLICT DO NOTHING`,
      [idLibro, nombre]);
  }
}

async function libroCompleto(db, isbn) {
  const { rows } = await db.query('SELECT * FROM catalogo WHERE isbn = $1', [isbn]);
  if (rows.length === 0) return null;
  const { rows: copias } = await db.query(
    `SELECT s.numero_copia, s.condicion, s.situacion
     FROM   ejemplar_situacion s JOIN libro l ON l.id_libro = s.id_libro
     WHERE  l.isbn = $1
     ORDER BY s.numero_copia`,
    [isbn]);
  return { ...rows[0], copias };
}

/**
 * @openapi
 * /libros:
 *   get:
 *     tags: [Libros]
 *     summary: Buscar en el catálogo
 *     description: |
 *       Lector y bibliotecario. El lector solo ve libros activos; el bibliotecario ve también los dados de baja
 *       (columna `activo`). `disponibles` se calcula a partir de los préstamos abiertos (no se guarda).
 *     parameters:
 *       - { name: q, in: query, schema: { type: string }, description: 'Texto en el título o en los autores, o el ISBN exacto', example: borges }
 *       - { name: categoria, in: query, schema: { type: string }, example: Novela }
 *       - { name: disponibles, in: query, schema: { type: boolean }, description: 'Solo libros con al menos una copia disponible' }
 *     responses:
 *       200:
 *         description: Libros que cumplen el filtro, por título
 *         content:
 *           application/json:
 *             schema: { type: array, items: { $ref: '#/components/schemas/Libro' } }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasLibros.get('/libros', requiere('lector', 'bibliotecario'), async (req, res) => {
  const q = texto(req.query.q) || null;
  const categoria = texto(req.query.categoria) || null;
  const disponibles = booleano(req.query.disponibles);
  if (disponibles === null) return res.status(400).json({ error: 'disponibles debe ser true o false' });
  const soloActivos = req.sesion.perfil === 'lector';

  const { rows } = await req.db.query(
    `SELECT * FROM catalogo
     WHERE ($1::text IS NULL OR titulo ILIKE '%' || $1 || '%' OR autores ILIKE '%' || $1 || '%' OR isbn = $1)
       AND ($2::text IS NULL OR lower(categoria) = lower($2))
       AND ($3::boolean IS NOT TRUE OR disponibles > 0)
       AND ($4::boolean IS NOT TRUE OR activo)
     ORDER BY titulo`,
    [q, categoria, disponibles ?? null, soloActivos]);
  res.json(rows);
});

/**
 * @openapi
 * /libros/{isbn}:
 *   get:
 *     tags: [Libros]
 *     summary: Consultar un libro
 *     description: Lector y bibliotecario. Al bibliotecario también le muestra cada copia con su situación.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     responses:
 *       200:
 *         description: El libro
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Libro' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.get('/libros/:isbn', requiere('lector', 'bibliotecario'), async (req, res) => {
  const isbn = isbnLimpio(req.params.isbn);
  if (req.sesion.perfil === 'lector') {
    const { rows } = await req.db.query('SELECT * FROM catalogo WHERE isbn = $1 AND activo', [isbn]);
    if (rows.length === 0) return res.status(404).json({ error: 'No existe un libro con ese ISBN' });
    return res.json(rows[0]);
  }
  const libro = await libroCompleto(req.db, isbn);
  if (!libro) return res.status(404).json({ error: 'No existe un libro con ese ISBN' });
  res.json(libro);
});

/**
 * @openapi
 * /libros:
 *   post:
 *     tags: [Libros]
 *     summary: Agregar un libro al catálogo
 *     description: |
 *       Solo bibliotecario. Crea el libro, su categoría y sus autores si no existen, los enlaces libro–autor y las
 *       copias iniciales, todo en una sola transacción. Mismas reglas que la carga CSV del Hito 2: ISBN de 13 dígitos
 *       (sin guiones), título obligatorio, año entre 1450 y el actual, al menos un autor.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LibroNuevo' }
 *     responses:
 *       201:
 *         description: Libro creado (encabezado Location con su URL)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Libro' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 */
rutasLibros.post('/libros', requiere('bibliotecario'), async (req, res) => {
  const cuerpo = req.body ?? {};
  if (rechazarSiFaltan(res, cuerpo, ['isbn', 'titulo', 'categoria', 'anio_publicacion', 'autores'])) return;
  const autores = listaAutores(cuerpo.autores);
  const problema = problemaLibro(cuerpo, autores);
  if (problema) return res.status(400).json({ error: problema });
  const copias = cuerpo.copias === undefined ? 1 : entero(cuerpo.copias, 0, 999);
  if (copias === null) return res.status(400).json({ error: 'copias debe ser un entero entre 0 y 999' });
  const isbn = isbnLimpio(cuerpo.isbn);

  await enTransaccion(req.db, async (cliente) => {
    const categoria = await idCategoria(cliente, texto(cuerpo.categoria));
    const { rows } = await cliente.query(
      `INSERT INTO libro (isbn, titulo, id_categoria, anio_publicacion)
       VALUES ($1, $2, $3, $4) RETURNING id_libro`,
      [isbn, texto(cuerpo.titulo), categoria, entero(cuerpo.anio_publicacion, 1450, 2100)]);
    const idLibro = rows[0].id_libro;
    await enlazarAutores(cliente, idLibro, autores);
    await cliente.query(
      'INSERT INTO ejemplar (id_libro, numero_copia) SELECT $1, generate_series(1, $2::integer)',
      [idLibro, copias]);
  });

  res.status(201).location(`/libros/${isbn}`).json(await libroCompleto(req.db, isbn));
});

/**
 * @openapi
 * /libros/{isbn}:
 *   put:
 *     tags: [Libros]
 *     summary: Modificar un libro
 *     description: Solo bibliotecario. Reemplaza título, categoría, año y autores. El ISBN no cambia (es la URL).
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LibroCambios' }
 *     responses:
 *       200:
 *         description: El libro como quedó
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Libro' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.put('/libros/:isbn', requiere('bibliotecario'), async (req, res) => {
  const cuerpo = req.body ?? {};
  if (rechazarSiFaltan(res, cuerpo, ['titulo', 'categoria', 'anio_publicacion', 'autores'])) return;
  const autores = listaAutores(cuerpo.autores);
  const problema = problemaLibro(cuerpo, autores);
  if (problema) return res.status(400).json({ error: problema });
  const isbn = isbnLimpio(req.params.isbn);

  const existe = await enTransaccion(req.db, async (cliente) => {
    const categoria = await idCategoria(cliente, texto(cuerpo.categoria));
    const { rows } = await cliente.query(
      `UPDATE libro SET titulo = $2, id_categoria = $3, anio_publicacion = $4
       WHERE  isbn = $1
       RETURNING id_libro`,
      [isbn, texto(cuerpo.titulo), categoria, entero(cuerpo.anio_publicacion, 1450, 2100)]);
    if (rows.length === 0) return false;
    await cliente.query('DELETE FROM libro_autor WHERE id_libro = $1', [rows[0].id_libro]);
    await enlazarAutores(cliente, rows[0].id_libro, autores);
    return true;
  });
  if (!existe) return res.status(404).json({ error: 'No existe un libro con ese ISBN' });
  res.json(await libroCompleto(req.db, isbn));
});

/**
 * @openapi
 * /libros/{isbn}:
 *   delete:
 *     tags: [Libros]
 *     summary: Dar de baja un libro
 *     description: |
 *       Solo bibliotecario. La baja es **inactivar** (`activo = false`), no borrar: el historial de préstamos se
 *       conserva y el rol del bibliotecario ni siquiera tiene DELETE sobre libro. Un libro inactivo no se presta
 *       (procedimiento registrar_prestamo) y desaparece del catálogo del lector.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     responses:
 *       204: { description: Libro dado de baja }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.delete('/libros/:isbn', requiere('bibliotecario'), async (req, res) => {
  const { rowCount } = await req.db.query(
    'UPDATE libro SET activo = false WHERE isbn = $1', [isbnLimpio(req.params.isbn)]);
  if (rowCount === 0) return res.status(404).json({ error: 'No existe un libro con ese ISBN' });
  res.status(204).end();
});

/**
 * @openapi
 * /libros/{isbn}:
 *   patch:
 *     tags: [Libros]
 *     summary: Reactivar (o inactivar) un libro
 *     description: Solo bibliotecario. Cambia solo la columna `activo`.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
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
 *         description: El libro como quedó
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Libro' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.patch('/libros/:isbn', requiere('bibliotecario'), async (req, res) => {
  const activo = booleano((req.body ?? {}).activo);
  if (activo === undefined || activo === null) return res.status(400).json({ error: 'activo debe ser true o false' });
  const isbn = isbnLimpio(req.params.isbn);
  const { rowCount } = await req.db.query('UPDATE libro SET activo = $2 WHERE isbn = $1', [isbn, activo]);
  if (rowCount === 0) return res.status(404).json({ error: 'No existe un libro con ese ISBN' });
  res.json(await libroCompleto(req.db, isbn));
});

/**
 * @openapi
 * /libros/{isbn}/ejemplares:
 *   post:
 *     tags: [Libros]
 *     summary: Agregar copias de un libro
 *     description: Solo bibliotecario. Las copias nuevas se numeran después de la última y quedan en condición BUENO.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               cantidad: { type: integer, example: 2, default: 1, description: '1 a 100' }
 *     responses:
 *       201:
 *         description: Las copias creadas
 *         content:
 *           application/json:
 *             schema: { type: array, items: { $ref: '#/components/schemas/Copia' } }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.post('/libros/:isbn/ejemplares', requiere('bibliotecario'), async (req, res) => {
  const cuerpo = req.body ?? {};
  const cantidad = cuerpo.cantidad === undefined ? 1 : entero(cuerpo.cantidad, 1, 100);
  if (cantidad === null) return res.status(400).json({ error: 'cantidad debe ser un entero entre 1 y 100' });
  const isbn = isbnLimpio(req.params.isbn);

  const { rows } = await req.db.query(
    `INSERT INTO ejemplar (id_libro, numero_copia)
     SELECT l.id_libro,
            coalesce((SELECT max(e.numero_copia) FROM ejemplar e WHERE e.id_libro = l.id_libro), 0) + n
     FROM   libro l, generate_series(1, $2::integer) AS n
     WHERE  l.isbn = $1
     RETURNING numero_copia, condicion`,
    [isbn, cantidad]);
  if (rows.length === 0) return res.status(404).json({ error: 'No existe un libro con ese ISBN' });
  res.status(201).location(`/libros/${isbn}`).json(rows.map((c) => ({ ...c, situacion: 'DISPONIBLE' })));
});

/**
 * @openapi
 * /libros/{isbn}/ejemplares/{numero}:
 *   patch:
 *     tags: [Libros]
 *     summary: Cambiar la condición física de una copia
 *     description: |
 *       Solo bibliotecario. BUENO, DANADO o PERDIDO. Solo una copia en BUENO se presta (trigger del Hito 4).
 *       Que esté prestada no se guarda: se calcula (situación PRESTADO).
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *       - { name: numero, in: path, required: true, schema: { type: integer, example: 1 } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [condicion]
 *             properties:
 *               condicion: { type: string, enum: [BUENO, DANADO, PERDIDO], example: DANADO }
 *     responses:
 *       200:
 *         description: La copia como quedó
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Copia' }
 *       400: { $ref: '#/components/responses/DatosInvalidos' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.patch('/libros/:isbn/ejemplares/:numero', requiere('bibliotecario'), async (req, res) => {
  const condicion = texto((req.body ?? {}).condicion)?.toUpperCase();
  if (!CONDICIONES.includes(condicion)) {
    return res.status(400).json({ error: `condicion debe ser una de: ${CONDICIONES.join(', ')}` });
  }
  const isbn = isbnLimpio(req.params.isbn);
  const { rows } = await req.db.query(
    `UPDATE ejemplar e SET condicion = $3
     FROM   libro l
     WHERE  l.id_libro = e.id_libro AND l.isbn = $1 AND e.numero_copia = $2
     RETURNING e.numero_copia`,
    [isbn, req.params.numero, condicion]);
  if (rows.length === 0) return res.status(404).json({ error: 'No existe esa copia de ese libro' });
  const libro = await libroCompleto(req.db, isbn);
  res.json(libro.copias.find((c) => c.numero_copia === rows[0].numero_copia));
});
