// validar.js — chequeos de forma de la petición (400) antes de ir a la base.
// Solo lo que la base no puede decir con un buen mensaje (falta un campo, un número que no es número). Las reglas
// de fondo (formato del ISBN, correo único, mora...) las valida la base y errores.js las traduce.

// Campos obligatorios que faltan o vienen vacíos
export function faltantes(cuerpo, campos) {
  return campos.filter((campo) => {
    const valor = cuerpo[campo];
    return valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '');
  });
}

// Responde 400 si falta algo; devuelve true si respondió (la ruta debe terminar ahí)
export function rechazarSiFaltan(res, cuerpo, campos) {
  const faltan = faltantes(cuerpo, campos);
  if (faltan.length === 0) return false;
  res.status(400).json({ error: `Faltan datos obligatorios: ${faltan.join(', ')}` });
  return true;
}

// Texto o null (para no mandar objetos ni arreglos donde la base espera texto)
export function texto(valor) {
  if (valor === undefined || valor === null) return null;
  return typeof valor === 'string' ? valor.trim() : String(valor).trim();
}

// ISBN como lo normaliza la carga CSV del Hito 2: sin guiones ni espacios
export function isbnLimpio(valor) {
  return texto(valor)?.replace(/[-\s]/g, '') ?? null;
}

// Teléfono como lo normaliza la carga CSV: sin espacios, guiones ni paréntesis
export function telefonoLimpio(valor) {
  const t = texto(valor)?.replace(/[\s\-()]/g, '');
  return t ? t : null;
}

// Entero dentro de un rango, o null si no lo es
export function entero(valor, minimo, maximo) {
  const n = typeof valor === 'number' ? valor : Number(texto(valor));
  return Number.isInteger(n) && n >= minimo && n <= maximo ? n : null;
}

// true / false desde JSON o desde la query string (?abiertos=true); undefined si no vino
export function booleano(valor) {
  if (valor === undefined || valor === null || valor === '') return undefined;
  if (typeof valor === 'boolean') return valor;
  if (['true', '1', 'si', 'sí'].includes(String(valor).toLowerCase())) return true;
  if (['false', '0', 'no'].includes(String(valor).toLowerCase())) return false;
  return null;                                                  // vino algo que no es booleano
}

// Lista de autores: acepta un arreglo de textos o un texto con nombres separados por ";"
export function listaAutores(valor) {
  const lista = Array.isArray(valor) ? valor : typeof valor === 'string' ? valor.split(';') : [];
  return [...new Set(lista.map(texto).filter(Boolean))];
}

export const LARGO_MINIMO_CONTRASENA = 8;
