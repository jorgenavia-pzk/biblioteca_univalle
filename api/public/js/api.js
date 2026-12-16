// api.js — la única puerta de la GUI hacia los datos: fetch a la API REST del Hito 5.
// La GUI no conoce la base de datos ni tiene credenciales de PostgreSQL. Guarda solo el token de la sesión
// (en sessionStorage: se borra al cerrar la pestaña) y lo manda en cada petición: Authorization: Bearer <token>.

const CLAVE = 'biblioteca.sesion';

export class ErrorApi extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

let sesion = leerSesion();

function leerSesion() {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE)) ?? null;
  } catch {
    return null;
  }
}

function guardarSesion(valor) {
  sesion = valor;
  try {
    if (valor) sessionStorage.setItem(CLAVE, JSON.stringify(valor));
    else sessionStorage.removeItem(CLAVE);
  } catch {
    // sin sessionStorage la sesión vive solo en memoria
  }
}

export function sesionActual() {
  return sesion;
}

// Petición a la API. Devuelve el JSON de la respuesta (o null si es 204) y lanza ErrorApi si no es 2xx.
export async function pedir(metodo, ruta, cuerpo) {
  const encabezados = {};
  if (sesion?.token) encabezados.Authorization = `Bearer ${sesion.token}`;
  if (cuerpo !== undefined) encabezados['Content-Type'] = 'application/json';

  let respuesta;
  try {
    respuesta = await fetch(ruta, {
      method: metodo,
      headers: encabezados,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi(0, 'No hay conexión con la API. Revise que esté encendida (docker compose up -d api).');
  }

  if (respuesta.status === 204) return null;
  const datos = await respuesta.json().catch(() => null);
  if (respuesta.ok) return datos;

  const mensaje = datos?.error ?? `La API respondió ${respuesta.status}`;
  // Sesión vencida (por ejemplo, la API se reinició o la cuenta se desactivó): volver al login
  if (respuesta.status === 401 && sesion && ruta !== '/login') {
    guardarSesion(null);
    window.dispatchEvent(new CustomEvent('sesion-terminada', { detail: 'Su sesión terminó. Inicie sesión de nuevo.' }));
  }
  throw new ErrorApi(respuesta.status, mensaje);
}

export const api = {
  get: (ruta) => pedir('GET', ruta),
  post: (ruta, cuerpo) => pedir('POST', ruta, cuerpo ?? {}),
  put: (ruta, cuerpo) => pedir('PUT', ruta, cuerpo),
  patch: (ruta, cuerpo) => pedir('PATCH', ruta, cuerpo),
  borrar: (ruta) => pedir('DELETE', ruta),
};

export async function iniciarSesion(usuario, contrasena) {
  const datos = await pedir('POST', '/login', { usuario, contrasena });
  guardarSesion(datos);
  return datos;
}

export async function cerrarSesion() {
  try {
    await pedir('POST', '/logout', {});
  } catch {
    // si la sesión ya no existía en la API, igual se cierra aquí
  }
  guardarSesion(null);
}

// Al recargar la página: confirmar con la API que el token guardado sigue sirviendo
export async function comprobarSesion() {
  if (!sesion) return null;
  try {
    const datos = await pedir('GET', '/sesion');
    guardarSesion({ ...sesion, ...datos });
    return sesion;
  } catch {
    guardarSesion(null);
    return null;
  }
}

// Construye una ruta con parámetros de búsqueda, omitiendo los vacíos
export function conParametros(ruta, parametros) {
  const busqueda = new URLSearchParams();
  for (const [clave, valor] of Object.entries(parametros)) {
    if (valor !== undefined && valor !== null && valor !== '') busqueda.set(clave, valor);
  }
  const texto = busqueda.toString();
  return texto ? `${ruta}?${texto}` : ruta;
}
