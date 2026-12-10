// app.js — arma la aplicación Express: JSON, documentación, rutas y traducción de errores
//
// Camino de una petición: app.js → requiere(perfil) en auth.js → la ruta → req.db.query (pool del rol del perfil)
// → si la base rechaza algo, errores.js lo traduce a un código HTTP. Express 5 pasa solo a errores.js los errores
// de las rutas async: no hace falta try/catch en cada ruta.

import express from 'express';
import { fileURLToPath } from 'node:url';
import { especificacion, paginaDocs } from './openapi.js';
import { manejarErrores } from './errores.js';
import { rutasSesion } from './rutas/sesion.js';
import { rutasLibros } from './rutas/libros.js';
import { rutasLectores } from './rutas/lectores.js';
import { rutasPrestamos } from './rutas/prestamos.js';
import { rutasReportes } from './rutas/reportes.js';
import { rutasCuentas } from './rutas/cuentas.js';

export const app = express();
app.disable('x-powered-by');
app.use(express.json());

// La GUI (Hito 6) va en api/public/: la sirve este mismo servidor en http://localhost:3000/ y así el navegador
// llama a la API sin configurar CORS. La GUI no tiene credenciales de la base: solo hace fetch a estas rutas.
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));

// Documentación: el documento OpenAPI y la página interactiva de Scalar
app.get('/openapi.json', (req, res) => res.json(especificacion));
app.get('/docs', (req, res) => res.type('html').send(paginaDocs));

app.use(rutasSesion);
app.use(rutasLibros);
app.use(rutasLectores);
app.use(rutasPrestamos);
app.use(rutasReportes);
app.use(rutasCuentas);

app.use((req, res) => {
  res.status(404).json({ error: `No existe la ruta ${req.method} ${req.path}. Documentación: /docs` });
});

app.use(manejarErrores);
