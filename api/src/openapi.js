// openapi.js — documento OpenAPI 3 de la API (S24, sección 10)
//
// Cada ruta lleva encima un comentario @openapi; swagger-jsdoc los junta con la definición de abajo (información
// general, seguridad y los componentes que se repiten). El resultado se sirve en /openapi.json y la página de Scalar
// en /docs lo muestra con un formulario para probar cada ruta.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import swaggerJsdoc from 'swagger-jsdoc';

// Ruta de las rutas relativa a la carpeta desde donde se arranca (con "/" también en Windows, para el glob)
const carpetaRutas = path
  .relative(process.cwd(), fileURLToPath(new URL('./rutas', import.meta.url)))
  .split(path.sep).join('/');

const error = (descripcion, ejemplo) => ({
  description: descripcion,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' }, example: { error: ejemplo } } },
});

const definicion = {
  openapi: '3.0.3',
  info: {
    title: 'API Biblioteca · Grupo 08',
    version: '1.0.0',
    description: [
      'API REST del sistema de gestión de biblioteca (proyecto final de Bases de Datos 750006C, Universidad del Valle).',
      '',
      '**Cómo probar:** `POST /login` con una cuenta de prueba, copiar el `token` de la respuesta y ponerlo como',
      '*Bearer token* en la autenticación de esta página.',
      '',
      '| Perfil | Usuario | Contraseña |',
      '|---|---|---|',
      '| Bibliotecario | `bibliotecario` | `Prueba2026*` |',
      '| Administrador | `administrador` | `Prueba2026*` |',
      '| Auditor | `auditor` | `Prueba2026*` |',
      '| Lector (Valentina, con un préstamo en mora) | `1000000003` | `1000000003` |',
      '',
      'Cada perfil consulta la base con su propio rol de PostgreSQL (`g08_*`, ninguno superusuario). Los errores',
      'de la base se traducen así: regla de negocio (`RAISE EXCEPTION`) → 422; dato repetido → 409;',
      'dato inválido → 400; permiso negado por la base → 403.',
    ].join('\n'),
  },
  servers: [{ url: '/' }],
  tags: [
    { name: 'Sesión', description: 'Login, sesión actual y cambio de contraseña (todos los perfiles)' },
    { name: 'Libros', description: 'Catálogo (lector y bibliotecario) y gestión de libros y copias (bibliotecario)' },
    { name: 'Lectores', description: 'Alta, cambios y baja de lectores (bibliotecario)' },
    { name: 'Préstamos', description: 'Préstamos y devoluciones con los procedimientos del Hito 4 (bibliotecario); historial propio (lector)' },
    { name: 'Reportes', description: 'Los cuatro reportes del proyecto (auditor)' },
    { name: 'Cuentas', description: 'Cuentas del personal: bibliotecarios y auditores (administrador)' },
  ],
  security: [{ bearer: [] }],
  components: {
    securitySchemes: {
      bearer: { type: 'http', scheme: 'bearer', description: 'El token que devuelve POST /login' },
    },
    parameters: {
      Isbn: {
        name: 'isbn', in: 'path', required: true, description: 'ISBN de 13 dígitos',
        schema: { type: 'string', example: '9780000000007' },
      },
      Documento: {
        name: 'documento', in: 'path', required: true, description: 'Documento del lector',
        schema: { type: 'string', example: '1000000003' },
      },
      IdPrestamo: {
        name: 'id', in: 'path', required: true, description: 'Número del préstamo',
        schema: { type: 'integer', example: 10 },
      },
      IdCuenta: {
        name: 'id', in: 'path', required: true, description: 'id_usuario de la cuenta',
        schema: { type: 'integer', example: 22 },
      },
    },
    responses: {
      DatosInvalidos: error('Petición mal formada o dato inválido', 'El ISBN debe tener exactamente 13 dígitos'),
      NoAutenticado: error('Sin sesión (falta el token o no es válido)', 'Debe iniciar sesión (encabezado Authorization: Bearer <token>)'),
      Prohibido: error('El perfil de la sesión no puede usar esta ruta', 'El perfil lector no puede usar esta ruta'),
      NoEncontrado: error('No existe', 'No existe un libro con ese ISBN'),
      Conflicto: error('Choca con un dato que ya existe', 'Ya existe un usuario con ese correo'),
      ReglaNegocio: error('Bien formada, pero viola una regla de negocio de la base', 'El lector Camila Hernández Torres está en mora: debe devolver sus préstamos vencidos antes de pedir otro'),
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          codigo: { type: 'string', description: 'SQLSTATE de PostgreSQL, cuando el error viene de la base' },
        },
      },
      Credenciales: {
        type: 'object', required: ['usuario', 'contrasena'],
        properties: { usuario: { type: 'string', example: 'bibliotecario' }, contrasena: { type: 'string', example: 'Prueba2026*' } },
      },
      Sesion: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          id_usuario: { type: 'integer' },
          usuario: { type: 'string' },
          nombre: { type: 'string' },
          perfil: { type: 'string', enum: ['lector', 'bibliotecario', 'administrador', 'auditor'] },
          documento: { type: 'string' },
        },
      },
      Libro: {
        type: 'object',
        properties: {
          isbn: { type: 'string', example: '9780000000007' },
          titulo: { type: 'string', example: 'Ficciones' },
          autores: { type: 'string', example: 'Jorge Luis Borges' },
          categoria: { type: 'string', example: 'Cuento' },
          anio_publicacion: { type: 'integer', example: 1944 },
          activo: { type: 'boolean' },
          total_copias: { type: 'integer', example: 2 },
          disponibles: { type: 'integer', example: 1 },
          copias: { type: 'array', items: { $ref: '#/components/schemas/Copia' }, description: 'Solo para el bibliotecario' },
        },
      },
      LibroNuevo: {
        type: 'object', required: ['isbn', 'titulo', 'categoria', 'anio_publicacion', 'autores'],
        properties: {
          isbn: { type: 'string', example: '9789580000001', description: '13 dígitos; se aceptan guiones y espacios' },
          titulo: { type: 'string', example: 'El coronel no tiene quien le escriba' },
          categoria: { type: 'string', example: 'Novela', description: 'Si no existe, se crea' },
          anio_publicacion: { type: 'integer', example: 1961 },
          autores: { type: 'array', items: { type: 'string' }, example: ['Gabriel García Márquez'], description: 'Al menos uno; los que no existen se crean' },
          copias: { type: 'integer', example: 2, default: 1, description: 'Copias iniciales (0 a 999)' },
        },
      },
      LibroCambios: {
        type: 'object', required: ['titulo', 'categoria', 'anio_publicacion', 'autores'],
        properties: {
          titulo: { type: 'string' },
          categoria: { type: 'string' },
          anio_publicacion: { type: 'integer' },
          autores: { type: 'array', items: { type: 'string' } },
        },
        example: { titulo: 'Ficciones', categoria: 'Cuento', anio_publicacion: 1944, autores: ['Jorge Luis Borges'] },
      },
      Copia: {
        type: 'object',
        properties: {
          numero_copia: { type: 'integer', example: 1 },
          condicion: { type: 'string', enum: ['BUENO', 'DANADO', 'PERDIDO'] },
          situacion: { type: 'string', enum: ['DISPONIBLE', 'PRESTADO', 'DANADO', 'PERDIDO'] },
        },
      },
      Lector: {
        type: 'object',
        properties: {
          id_usuario: { type: 'integer' },
          documento: { type: 'string', example: '1000000003' },
          nombres: { type: 'string', example: 'Valentina' },
          apellidos: { type: 'string', example: 'López Díaz' },
          correo: { type: 'string', example: 'valentina.lopez@correo-ejemplo.edu.co' },
          telefono: { type: 'string', nullable: true, example: '3001000003' },
          activo: { type: 'boolean' },
          prestamos_abiertos: { type: 'integer', example: 2 },
          en_mora: { type: 'boolean' },
        },
      },
      LectorNuevo: {
        type: 'object', required: ['documento', 'nombres', 'apellidos', 'correo'],
        properties: {
          documento: { type: 'string', example: '1000000099', description: '6 a 15 dígitos; también es el usuario y la clave inicial' },
          nombres: { type: 'string', example: 'Laura' },
          apellidos: { type: 'string', example: 'Ríos Mejía' },
          correo: { type: 'string', example: 'laura.rios@correo-ejemplo.edu.co' },
          telefono: { type: 'string', example: '300 100 0099', description: 'Opcional; se quitan espacios, guiones y paréntesis' },
        },
      },
      LectorCambios: {
        type: 'object', required: ['nombres', 'apellidos', 'correo'],
        properties: {
          nombres: { type: 'string' }, apellidos: { type: 'string' }, correo: { type: 'string' },
          telefono: { type: 'string', nullable: true },
        },
        example: { nombres: 'Laura', apellidos: 'Ríos Mejía', correo: 'laura.rios@correo-ejemplo.edu.co', telefono: '3001000099' },
      },
      Prestamo: {
        type: 'object',
        properties: {
          id_prestamo: { type: 'integer', example: 29 },
          documento: { type: 'string', example: '1000000006' },
          lector: { type: 'string', example: 'Sebastián González Morales' },
          isbn: { type: 'string', example: '9780000000008' },
          titulo: { type: 'string', example: 'El Aleph' },
          numero_copia: { type: 'integer', example: 1 },
          fecha_prestamo: { type: 'string', format: 'date' },
          fecha_vencimiento: { type: 'string', format: 'date' },
          fecha_devolucion: { type: 'string', format: 'date', nullable: true },
          registrado_por: { type: 'string', example: 'bibliotecario' },
          recibido_por: { type: 'string', nullable: true },
          estado: { type: 'string', enum: ['ABIERTO', 'EN MORA', 'DEVUELTO'] },
          dias_mora: { type: 'integer', example: 0 },
          dias_retraso: { type: 'integer', nullable: true, description: 'Solo en préstamos devueltos' },
        },
      },
      PrestamoNuevo: {
        type: 'object', required: ['documento', 'isbn'],
        properties: {
          documento: { type: 'string', example: '1000000006', description: 'Documento del lector' },
          isbn: { type: 'string', example: '9780000000008' },
        },
      },
      Cuenta: {
        type: 'object',
        properties: {
          id_usuario: { type: 'integer' },
          usuario: { type: 'string', example: 'pedro' },
          documento: { type: 'string' },
          nombres: { type: 'string' },
          apellidos: { type: 'string' },
          correo: { type: 'string' },
          telefono: { type: 'string', nullable: true },
          perfil: { type: 'string', enum: ['LECTOR', 'BIBLIOTECARIO', 'ADMINISTRADOR', 'AUDITOR'] },
          activo: { type: 'boolean' },
          creado_por: { type: 'string', nullable: true },
        },
      },
      CuentaNueva: {
        type: 'object', required: ['usuario', 'contrasena', 'perfil', 'documento', 'nombres', 'apellidos', 'correo'],
        properties: {
          usuario: { type: 'string', example: 'pedro' },
          contrasena: { type: 'string', example: 'pedro-segura-1', description: 'Mínimo 8 caracteres; se guarda con hash bcrypt' },
          perfil: { type: 'string', enum: ['BIBLIOTECARIO', 'AUDITOR'], example: 'BIBLIOTECARIO' },
          documento: { type: 'string', example: '3000000010' },
          nombres: { type: 'string', example: 'Pedro' },
          apellidos: { type: 'string', example: 'Pérez Gil' },
          correo: { type: 'string', example: 'pedro.perez@correo-ejemplo.edu.co' },
          telefono: { type: 'string', example: '3003000010' },
        },
      },
    },
  },
};

export const especificacion = swaggerJsdoc({
  definition: definicion,
  apis: [`${carpetaRutas || '.'}/*.js`],
  failOnErrors: true,                    // un comentario @openapi mal escrito detiene el arranque
});

// Página de Scalar (documentación interactiva). Se carga desde su CDN con la versión fija (no hace falta otra
// dependencia de npm y una versión nueva de Scalar no la puede romper). Necesita internet en el navegador.
export const paginaDocs = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>API Biblioteca · Grupo 08</title>
</head>
<body>
  <div id="app"></div>
  <noscript>Esta página necesita JavaScript. El documento OpenAPI está en <a href="/openapi.json">/openapi.json</a>.</noscript>
  <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.48.0"></script>
  <script>
    if (window.Scalar && typeof Scalar.createApiReference === 'function') {
      Scalar.createApiReference('#app', { url: '/openapi.json', persistAuth: true });
    } else {
      document.getElementById('app').innerHTML =
        '<p>No se pudo cargar Scalar (¿sin internet?). El documento OpenAPI está en <a href="/openapi.json">/openapi.json</a>.</p>';
    }
  </script>
</body>
</html>`;
