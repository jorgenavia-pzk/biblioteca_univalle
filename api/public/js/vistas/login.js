// vistas/login.js — inicio de sesión (POST /login)

import { iniciarSesion } from '../api.js';
import { h, vaciar, campo } from '../ui.js';

// Cuentas de los datos de prueba (datos-prueba.sql y la carga CSV). Solo para la demostración del proyecto.
const CUENTAS_PRUEBA = [
  ['Bibliotecario', 'bibliotecario', 'Prueba2026*'],
  ['Administrador', 'administrador', 'Prueba2026*'],
  ['Auditor', 'auditor', 'Prueba2026*'],
  ['Lectora (Valentina, en mora)', '1000000003', '1000000003'],
  ['Lectora (Mariana, al día)', '1000000001', '1000000001'],
];

export function vistaLogin(raiz, alEntrar) {
  const usuario = campo({ nombre: 'usuario', etiqueta: 'Usuario', requerido: true, autocompletar: 'username' });
  const contrasena = campo({ nombre: 'contrasena', etiqueta: 'Contraseña', tipo: 'password', requerido: true, autocompletar: 'current-password' });
  const error = h('p', { class: 'error-formulario', role: 'alert' });
  const boton = h('button', { class: 'boton', type: 'submit', texto: 'Iniciar sesión' });

  const form = h('form', {}, usuario, contrasena, error, boton);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    boton.disabled = true;
    try {
      await iniciarSesion(form.usuario.value.trim(), form.contrasena.value);
      alEntrar();
    } catch (err) {
      error.textContent = err.message;
      form.contrasena.value = '';
      form.contrasena.focus();
    } finally {
      boton.disabled = false;
    }
  });

  const rellenar = (u, c) => {
    form.usuario.value = u;
    form.contrasena.value = c;
    boton.focus();
  };

  vaciar(raiz,
    h('div', { class: 'acceso' },
      h('section', { class: 'acceso__portada' },
        h('div', {},
          h('h1', { texto: 'Biblioteca' }),
          h('p', { texto: 'Catálogo, préstamos y devoluciones, lectores y reportes en un solo lugar.' })),
        h('div', { class: 'acceso__lomo', 'aria-hidden': 'true' },
          [92, 70, 110, 84, 64, 100, 76, 118, 58, 96, 88, 72].map((alto) => h('span', { style: `height:${alto}%` }))),
        h('p', { class: 'acceso__pie', texto: 'Proyecto final de Bases de Datos (750006C), Universidad del Valle. Grupo 08.' })),
      h('section', { class: 'acceso__formulario' },
        h('div', { class: 'acceso__caja' },
          h('h2', { texto: 'Iniciar sesión' }),
          form,
          h('details', { class: 'pruebas' },
            h('summary', { texto: 'Cuentas de prueba' }),
            h('p', { texto: 'Los lectores entran con su documento como usuario y contraseña inicial.' }),
            h('table', {}, h('tbody', {}, CUENTAS_PRUEBA.map(([perfil, u, c]) =>
              h('tr', {},
                h('td', { texto: perfil }),
                h('td', {}, h('button', { type: 'button', texto: u, onclick: () => rellenar(u, c), 'aria-label': `Usar la cuenta ${u}` })))))))))));

  form.usuario.focus();
}
