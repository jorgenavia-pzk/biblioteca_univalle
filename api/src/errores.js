// errores.js — traduce los errores de PostgreSQL a códigos HTTP (S24, sección 8.4)
//
// La API no repite las reglas que la base ya valida (CHECK, UNIQUE, FK, triggers y procedimientos del Hito 4):
// las deja fallar y traduce el código SQLSTATE que pg pone en err.code. Así, el RAISE EXCEPTION
// 'El lector … está en mora' del trigger prestamo_validar le llega a la GUI como un 422 con ese mensaje.

const HTTP_POR_SQLSTATE = {
  '23505': 409,   // unique_violation: ISBN, documento, correo o usuario repetido
  '23503': 409,   // foreign_key_violation
  '23514': 400,   // check_violation: ISBN de 13 dígitos, correo, teléfono, año...
  '23502': 400,   // not_null_violation: falta un dato obligatorio
  '22P02': 400,   // invalid_text_representation: "abc" donde va un número, condición que no existe
  '22001': 400,   // string_data_right_truncation: texto más largo que la columna
  '22003': 400,   // numeric_value_out_of_range
  '22007': 400,   // invalid_datetime_format
  '22008': 400,   // datetime_field_overflow
  'P0001': 422,   // raise_exception: regla de negocio de un procedimiento, función o trigger
  '42501': 403,   // insufficient_privilege: el rol del perfil no tiene permiso (segunda barrera, roles.sql)
};

// Mensajes legibles para las restricciones del esquema (01_esquema.sql). Si no está aquí, va el mensaje de PostgreSQL.
const MENSAJE_POR_RESTRICCION = {
  libro_isbn_key:               'Ya existe un libro con ese ISBN',
  libro_isbn_check:             'El ISBN debe tener exactamente 13 dígitos',
  libro_titulo_check:           'El título no puede estar vacío',
  libro_anio_publicacion_check: 'El año de publicación debe estar entre 1450 y 2100',
  autor_nombre_check:           'El nombre del autor no puede estar vacío',
  categoria_nombre_check:       'La categoría no puede estar vacía',
  ejemplar_numero_copia_check:  'El número de copia debe ser mayor que cero',
  usuario_documento_key:        'Ya existe un usuario con ese documento',
  usuario_username_key:         'Ya existe una cuenta con ese nombre de usuario',
  usuario_correo_lower_uk:      'Ya existe un usuario con ese correo',
  usuario_documento_check:      'El documento debe tener entre 6 y 15 dígitos',
  usuario_correo_check:         'El correo no tiene un formato válido',
  usuario_telefono_check:       'El teléfono debe tener entre 7 y 15 dígitos',
  usuario_nombres_check:        'Los nombres no pueden estar vacíos',
  usuario_apellidos_check:      'Los apellidos no pueden estar vacíos',
  prestamo_copia_abierta_uk:    'Esa copia ya tiene un préstamo abierto',
};

// eslint-disable-next-line no-unused-vars
export function manejarErrores(err, req, res, next) {
  // Cuerpo que no es JSON válido (lo detecta express.json)
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es un JSON válido' });
  }
  if (err.status >= 400 && err.status < 500 && err.expose) {
    return res.status(err.status).json({ error: err.message });
  }

  const http = HTTP_POR_SQLSTATE[err.code];
  if (http) {
    const error = MENSAJE_POR_RESTRICCION[err.constraint]
      ?? (err.code.startsWith('22') ? `Dato con formato inválido: ${err.message}` : err.message);
    return res.status(http).json({ error, codigo: err.code });
  }

  // Cualquier otro error: el detalle va a la consola del servidor, nunca al cliente (da pistas sobre las tablas)
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl ?? req.url}`, err);
  res.status(500).json({ error: 'Error interno del servidor' });
}
