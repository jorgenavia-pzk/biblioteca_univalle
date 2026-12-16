// vistas/mi-cuenta.js — cambiar la propia contraseña (todos los perfiles). POST /mi-cuenta/contrasena.

import { api, sesionActual } from '../api.js';
import { h, vaciar, encabezado, formulario, aviso } from '../ui.js';

export async function vistaMiCuenta(contenedor) {
  const sesion = sesionActual();
  const form = formulario({
    campos: [
      { nombre: 'actual', etiqueta: 'Contraseña actual', tipo: 'password', requerido: true, autocompletar: 'current-password' },
      { nombre: 'nueva', etiqueta: 'Contraseña nueva', tipo: 'password', requerido: true, minimo: 8, autocompletar: 'new-password', ayuda: 'Mínimo 8 caracteres.' },
      { nombre: 'confirmacion', etiqueta: 'Repita la contraseña nueva', tipo: 'password', requerido: true, autocompletar: 'new-password' },
    ],
    enviar: 'Cambiar contraseña',
    alEnviar: async (d, f) => {
      if (d.nueva !== d.confirmacion) throw new Error('Las dos contraseñas nuevas no coinciden.');
      await api.post('/mi-cuenta/contrasena', { actual: d.actual, nueva: d.nueva });
      f.reset();
      aviso('Contraseña cambiada. Las demás sesiones de su cuenta se cerraron.');
    },
  });

  vaciar(contenedor,
    encabezado('Mi contraseña', `Cuenta: ${sesion.usuario}.${sesion.perfil === 'lector' ? ' Si nunca la ha cambiado, su contraseña actual es su documento.' : ''}`),
    h('div', { style: 'max-width: 420px' }, form));
}
