// app.js — arranque de la GUI: sesión, barra con el menú del perfil y enrutador por hash (#/libros, #/lectores/123...)
//
// El menú que ve cada perfil es solo comodidad: si alguien escribe a mano #/cuentas siendo lector, la API responde
// 403 y la vista muestra ese error. La seguridad real está en la API (requiere) y en los roles de PostgreSQL.

import { sesionActual, comprobarSesion, cerrarSesion } from './api.js';
import { h, vaciar, aviso, errorCarga, cargando } from './ui.js';
import { vistaLogin } from './vistas/login.js';
import { vistaCatalogo } from './vistas/catalogo.js';
import { vistaMisPrestamos } from './vistas/mis-prestamos.js';
import { vistaPrestamos } from './vistas/prestamos.js';
import { vistaLibros, vistaLibro } from './vistas/libros.js';
import { vistaLectores, vistaLector } from './vistas/lectores.js';
import { vistaCuentas } from './vistas/cuentas.js';
import { vistaReportes } from './vistas/reportes.js';
import { vistaMiCuenta } from './vistas/mi-cuenta.js';

const NOMBRE_PERFIL = {
  lector: 'Lector', bibliotecario: 'Bibliotecario', administrador: 'Administrador', auditor: 'Auditor',
};

// Menú de cada perfil. La primera opción es su página de inicio.
const MENU = {
  lector: [['catalogo', 'Catálogo'], ['mis-prestamos', 'Mis préstamos']],
  bibliotecario: [['prestamos', 'Préstamos'], ['libros', 'Libros'], ['lectores', 'Lectores']],
  administrador: [['cuentas', 'Cuentas']],
  auditor: [['reportes', 'Reportes']],
};

// Ruta → vista. Las vistas con detalle reciben el resto de la ruta (#/libros/9780000000007 → ['9780000000007']).
const VISTAS = {
  catalogo: vistaCatalogo,
  'mis-prestamos': vistaMisPrestamos,
  prestamos: vistaPrestamos,
  libros: (c, [isbn]) => (isbn ? vistaLibro(c, isbn) : vistaLibros(c)),
  lectores: (c, [documento]) => (documento ? vistaLector(c, documento) : vistaLectores(c)),
  cuentas: vistaCuentas,
  reportes: vistaReportes,
  'mi-cuenta': vistaMiCuenta,
};

const raiz = document.getElementById('app');
let principal;

function inicio() {
  const perfil = sesionActual()?.perfil;
  return MENU[perfil]?.[0]?.[0] ?? 'mi-cuenta';
}

function mostrarLogin() {
  history.replaceState(null, '', location.pathname);
  vistaLogin(raiz, () => {
    location.hash = `#/${inicio()}`;
    mostrarAplicacion();
  });
}

function mostrarAplicacion() {
  const sesion = sesionActual();
  const menu = h('nav', { class: 'menu', 'aria-label': 'Secciones' },
    (MENU[sesion.perfil] ?? []).map(([ruta, texto]) => h('a', { href: `#/${ruta}`, 'data-ruta': ruta, texto })));

  principal = h('main', { class: 'principal', id: 'principal', tabIndex: -1 });
  vaciar(raiz,
    h('header', { class: 'barra' },
      h('div', { class: 'barra__contenido' },
        h('a', { class: 'marca', href: `#/${inicio()}` }, h('img', { src: 'img/icono.svg', alt: '' }), 'Biblioteca'),
        menu,
        h('div', { class: 'usuario' },
          h('span', { class: 'quien' }, h('strong', { texto: sesion.nombre }), ` (${NOMBRE_PERFIL[sesion.perfil]})`),
          h('a', { class: 'boton boton--enlace', href: '#/mi-cuenta', texto: 'Mi contraseña' }),
          h('button', {
            class: 'boton boton--enlace', type: 'button', texto: 'Cerrar sesión',
            onclick: async () => { await cerrarSesion(); mostrarLogin(); },
          })))),
    principal);
  enrutar();
}

async function enrutar() {
  if (!sesionActual() || !principal) return;
  const partes = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (partes.length === 0) { location.replace(`#/${inicio()}`); return; }
  const [ruta, ...resto] = partes;

  document.querySelectorAll('.menu a').forEach((a) => {
    if (a.dataset.ruta === ruta) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  const vista = VISTAS[ruta];
  vaciar(principal, cargando());
  if (!vista) {
    vaciar(principal, errorCarga(new Error('Esa página no existe. Use el menú de arriba.')));
    return;
  }
  try {
    await vista(principal, resto);
  } catch (err) {
    vaciar(principal, errorCarga(err));
  }
  principal.focus({ preventScroll: true });
}

window.addEventListener('hashchange', enrutar);
window.addEventListener('sesion-terminada', (e) => {
  aviso(e.detail, 'error');
  mostrarLogin();
});

const sesion = await comprobarSesion();
if (sesion) mostrarAplicacion();
else mostrarLogin();
