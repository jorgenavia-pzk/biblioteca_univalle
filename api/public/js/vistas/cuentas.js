// vistas/cuentas.js — cuentas del personal (administrador)
//   GET /cuentas?perfil=, POST /cuentas (bibliotecario o auditor), PATCH /cuentas/{id} (activar, desactivar, contraseña)
//   La API nunca devuelve el hash, y el rol g08_administrador ni siquiera puede leer esa columna.

import { api, conParametros } from '../api.js';
import { h, vaciar, encabezado, tabla, dosLineas, etiquetaActivo, campo, formulario, dialogo, confirmar, aviso, plural, errorCarga } from '../ui.js';

const PERFILES = { LECTOR: 'Lector', BIBLIOTECARIO: 'Bibliotecario', ADMINISTRADOR: 'Administrador', AUDITOR: 'Auditor' };
const GESTIONABLE = (c) => c.perfil === 'BIBLIOTECARIO' || c.perfil === 'AUDITOR';

export async function vistaCuentas(contenedor) {
  const lista = h('div');
  const filtros = h('form', { class: 'filtros' },
    campo({
      nombre: 'perfil', etiqueta: 'Mostrar', tipo: 'select',
      opciones: [['', 'Personal (todas menos lectores)'], ['BIBLIOTECARIO', 'Bibliotecarios'], ['AUDITOR', 'Auditores'], ['ADMINISTRADOR', 'Administradores'], ['LECTOR', 'Lectores']],
    }));
  filtros.perfil.addEventListener('change', () => cargar());

  async function cambiarEstado(c) {
    const activar = !c.activo;
    if (!activar && !await confirmar('Desactivar cuenta', `${c.usuario} no podrá iniciar sesión y sus sesiones abiertas se cerrarán.`, { accion: 'Desactivar', peligro: true })) return;
    try {
      await api.patch(`/cuentas/${c.id_usuario}`, { activo: activar });
      aviso(activar ? `Cuenta ${c.usuario} activada.` : `Cuenta ${c.usuario} desactivada.`);
      await cargar();
    } catch (err) {
      aviso(err.message, 'error');
    }
  }

  function nuevaContrasena(c) {
    dialogo(`Nueva contraseña para ${c.usuario}`, (cerrar) => formulario({
      campos: [
        { nombre: 'contrasena', etiqueta: 'Contraseña nueva', tipo: 'password', requerido: true, minimo: 8, autocompletar: 'new-password', ayuda: 'Mínimo 8 caracteres. Se guarda con hash.' },
        { nombre: 'confirmacion', etiqueta: 'Repita la contraseña', tipo: 'password', requerido: true, autocompletar: 'new-password' },
      ],
      enviar: 'Cambiar contraseña',
      cancelar: cerrar,
      alEnviar: async (d) => {
        if (d.contrasena !== d.confirmacion) throw new Error('Las dos contraseñas no coinciden.');
        await api.patch(`/cuentas/${c.id_usuario}`, { contrasena: d.contrasena });
        cerrar();
        aviso(`Contraseña de ${c.usuario} cambiada. Sus sesiones abiertas se cerraron.`);
      },
    }));
  }

  async function cargar() {
    try {
      const cuentas = await api.get(conParametros('/cuentas', { perfil: filtros.perfil.value }));
      vaciar(lista,
        h('p', { class: 'resumen', texto: plural(cuentas.length, 'cuenta') }),
        tabla({
          etiqueta: 'Cuentas',
          filas: cuentas,
          vacio: 'No hay cuentas de ese perfil.',
          columnas: [
            { titulo: 'Usuario', valor: (c) => dosLineas(c.usuario, `${c.nombres} ${c.apellidos}`) },
            { titulo: 'Perfil', valor: (c) => PERFILES[c.perfil] ?? c.perfil },
            { titulo: 'Correo', valor: (c) => c.correo },
            { titulo: 'Creada por', valor: (c) => c.creado_por ?? 'Carga inicial' },
            { titulo: 'Estado', valor: (c) => etiquetaActivo(c.activo, { si: 'Activa', no: 'Desactivada' }) },
            {
              titulo: 'Acciones', clase: 'acciones',
              valor: (c) => (GESTIONABLE(c) ? h('div', { class: 'botonera', style: 'justify-content: flex-end' },
                h('button', { class: 'boton boton--secundario boton--chico', type: 'button', texto: 'Nueva contraseña', onclick: () => nuevaContrasena(c) }),
                h('button', {
                  class: `boton boton--chico ${c.activo ? 'boton--peligro' : 'boton--secundario'}`, type: 'button',
                  texto: c.activo ? 'Desactivar' : 'Activar', onclick: () => cambiarEstado(c),
                })) : h('span', { class: 'secundario', texto: c.perfil === 'LECTOR' ? 'La gestiona el bibliotecario' : '' })),
            },
          ],
        }));
    } catch (err) {
      vaciar(lista, errorCarga(err));
    }
  }

  const crear = h('button', {
    class: 'boton', type: 'button', texto: 'Crear cuenta',
    onclick: () => dialogo('Crear cuenta del personal', (cerrar) => formulario({
      campos: [
        { nombre: 'perfil', etiqueta: 'Perfil', tipo: 'select', requerido: true, opciones: [['BIBLIOTECARIO', 'Bibliotecario'], ['AUDITOR', 'Auditor']] },
        { nombre: 'usuario', etiqueta: 'Usuario', requerido: true, ayuda: 'Con este nombre inicia sesión' },
        { nombre: 'contrasena', etiqueta: 'Contraseña', tipo: 'password', requerido: true, minimo: 8, autocompletar: 'new-password', ayuda: 'Mínimo 8 caracteres. Se guarda con hash.' },
        { nombre: 'documento', etiqueta: 'Documento', requerido: true, modo: 'numeric' },
        { nombre: 'nombres', etiqueta: 'Nombres', requerido: true },
        { nombre: 'apellidos', etiqueta: 'Apellidos', requerido: true },
        { nombre: 'correo', etiqueta: 'Correo', tipo: 'email', requerido: true },
        { nombre: 'telefono', etiqueta: 'Teléfono', tipo: 'tel', requerido: false },
      ],
      rejilla: true,
      enviar: 'Crear cuenta',
      cancelar: cerrar,
      alEnviar: async (d) => {
        const cuenta = await api.post('/cuentas', d);
        cerrar();
        aviso(`Cuenta ${cuenta.usuario} creada (${PERFILES[cuenta.perfil].toLowerCase()}).`);
        filtros.perfil.value = '';
        await cargar();
      },
    })),
  });

  vaciar(contenedor,
    encabezado('Cuentas', 'Cree y desactive las cuentas de bibliotecarios y auditores. Los lectores los registra el bibliotecario.', crear),
    filtros,
    lista);
  await cargar();
}
