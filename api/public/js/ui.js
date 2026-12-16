// ui.js — piezas de interfaz reutilizables: crear elementos, tablas, formularios, diálogos, avisos y formatos.
// Todo el texto que viene de la API se pone con textContent (nunca con innerHTML): un título o un nombre con
// etiquetas HTML se muestra como texto y no se ejecuta.

// Crea un elemento: h('button', { class: 'boton', onclick: fn }, 'Guardar')
export function h(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos ?? {})) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (clave.startsWith('on') && typeof valor === 'function') nodo.addEventListener(clave.slice(2), valor);
    else if (clave === 'class') nodo.className = valor;
    else if (clave === 'texto') nodo.textContent = valor;
    else if (clave in nodo && clave !== 'list' && clave !== 'form') nodo[clave] = valor;
    else nodo.setAttribute(clave, valor === true ? '' : valor);
  }
  agregar(nodo, hijos);
  return nodo;
}

function agregar(nodo, hijos) {
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    nodo.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  }
}

export function vaciar(nodo, ...hijos) {
  nodo.replaceChildren();
  agregar(nodo, hijos);
  return nodo;
}

// ------------------------------------------------------------------ Formatos

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// '2026-11-19' → '19 nov 2026' (sin pasar por Date: así no se corre un día por la zona horaria)
export function fecha(iso) {
  if (!iso) return '';
  const [anio, mes, dia] = String(iso).slice(0, 10).split('-');
  return `${Number(dia)} ${MESES[Number(mes) - 1]} ${anio}`;
}

export function plural(n, singular, varios) {
  return `${n} ${n === 1 ? singular : varios ?? `${singular}s`}`;
}

// ------------------------------------------------------------------ Sellos y etiquetas

const SELLOS = {
  ABIERTO: ['sello--abierto', 'Abierto'],
  'EN MORA': ['sello--mora', 'En mora'],
  DEVUELTO: ['sello--devuelto', 'Devuelto'],
};

export function sello(estado, diasMora) {
  const [clase, texto] = SELLOS[estado] ?? ['sello--devuelto', estado];
  return h('span', {},
    h('span', { class: `sello ${clase}`, texto }),
    estado === 'EN MORA' && diasMora > 0 ? h('span', { class: 'dias-mora', texto: `${plural(diasMora, 'día')} de mora` }) : null);
}

export function etiquetaActivo(activo, { si = 'Activo', no = 'Dado de baja' } = {}) {
  return h('span', { class: `etiqueta ${activo ? 'etiqueta--activo' : 'etiqueta--inactivo'}`, texto: activo ? si : no });
}

// ------------------------------------------------------------------ Avisos

let contenedorAvisos;

export function aviso(mensaje, tipo = 'exito') {
  if (!contenedorAvisos || !document.body.contains(contenedorAvisos)) {
    contenedorAvisos = h('div', { class: 'avisos', role: 'status', 'aria-live': 'polite' });
    document.body.append(contenedorAvisos);
  }
  const caja = h('div', { class: `aviso aviso--${tipo}`, role: tipo === 'error' ? 'alert' : null },
    h('span', { texto: mensaje }),
    h('button', { type: 'button', 'aria-label': 'Cerrar aviso', onclick: () => caja.remove() }, '×'));
  contenedorAvisos.append(caja);
  setTimeout(() => caja.remove(), tipo === 'error' ? 9000 : 6000);
}

// ------------------------------------------------------------------ Tablas

// columnas: [{ titulo, valor: (fila) => texto o nodo, clase }]
export function tabla({ columnas, filas, vacio = 'No hay datos para mostrar.', alElegir, etiqueta }) {
  if (filas.length === 0) {
    return h('div', { class: 'marco-tabla' }, h('p', { class: 'vacio', texto: vacio }));
  }
  const cuerpo = h('tbody', {}, filas.map((fila) => {
    const tr = h('tr', {}, columnas.map((c) => h('td', { class: c.clase }, c.valor(fila))));
    if (alElegir) {
      tr.classList.add('clic');
      tr.tabIndex = 0;
      tr.addEventListener('click', (e) => { if (!e.target.closest('button, a, select, input')) alElegir(fila); });
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === tr) alElegir(fila); });
    }
    return tr;
  }));
  return h('div', { class: 'marco-tabla' },
    h('table', { class: 'tabla', 'aria-label': etiqueta },
      h('thead', {}, h('tr', {}, columnas.map((c) => h('th', { class: c.clase, scope: 'col', texto: c.titulo })))),
      cuerpo));
}

// Texto principal con una línea secundaria debajo (por ejemplo, título y autores)
export function dosLineas(principal, secundario, clase) {
  return [h('span', { class: clase, texto: principal }), secundario ? h('span', { class: 'secundario', texto: secundario }) : null];
}

// ------------------------------------------------------------------ Formularios

// campos: [{ nombre, etiqueta, tipo, requerido, valor, opciones: [[valor, texto]], ayuda, ... }]
export function campo(def) {
  const id = `campo-${def.nombre}-${Math.random().toString(36).slice(2, 7)}`;
  let control;
  if (def.tipo === 'select') {
    control = h('select', { id, name: def.nombre, required: def.requerido },
      def.opciones.map(([valor, texto]) => h('option', { value: valor, texto, selected: String(def.valor ?? '') === String(valor) })));
  } else if (def.tipo === 'textarea') {
    control = h('textarea', { id, name: def.nombre, required: def.requerido, rows: def.filas ?? 3, placeholder: def.placeholder });
    control.value = def.valor ?? '';
  } else if (def.tipo === 'checkbox') {
    return h('label', { class: 'casilla' },
      h('input', { type: 'checkbox', name: def.nombre, checked: !!def.valor }), def.etiqueta);
  } else {
    control = h('input', {
      id, name: def.nombre, type: def.tipo ?? 'text', required: def.requerido, placeholder: def.placeholder,
      autocomplete: def.autocompletar ?? 'off', min: def.min, max: def.max, minLength: def.minimo,
      inputMode: def.modo, pattern: def.patron, list: def.lista,
    });
    control.value = def.valor ?? '';
  }
  return h('label', { class: `campo ${def.clase ?? ''}`, for: id },
    h('span', { texto: def.etiqueta + (def.requerido === false ? ' (opcional)' : '') }),
    control,
    def.ayuda ? h('small', { texto: def.ayuda }) : null);
}

// Lee un formulario como objeto. Las casillas dan true/false.
export function datosDe(form) {
  const datos = {};
  for (const control of form.elements) {
    if (!control.name) continue;
    if (control.type === 'checkbox') datos[control.name] = control.checked;
    else if (control.type === 'password') datos[control.name] = control.value;      // las contraseñas no se recortan
    else datos[control.name] = control.value.trim();
  }
  return datos;
}

// Formulario con envío asíncrono: deshabilita el botón mientras espera y muestra el error de la API dentro del formulario.
export function formulario({ campos, enviar = 'Guardar', alEnviar, cancelar, rejilla = false, extra }) {
  const error = h('p', { class: 'error-formulario', role: 'alert' });
  const boton = h('button', { class: 'boton', type: 'submit', texto: enviar });
  const controles = campos.map((c) => (c instanceof Node ? c : campo(c)));
  const form = h('form', { novalidate: false },
    rejilla ? h('div', { class: 'rejilla' }, controles) : controles,
    extra,
    error,
    h('div', { class: 'dialogo__pie' },
      cancelar ? h('button', { class: 'boton boton--secundario', type: 'button', texto: 'Cancelar', onclick: cancelar }) : null,
      boton));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    boton.disabled = true;
    try {
      await alEnviar(datosDe(form), form);
    } catch (err) {
      error.textContent = err.message;
    } finally {
      boton.disabled = false;
    }
  });
  return form;
}

// ------------------------------------------------------------------ Diálogos

export function dialogo(titulo, construir) {
  const dlg = h('dialog', { 'aria-label': titulo });
  const cerrar = () => { dlg.close(); };
  dlg.addEventListener('close', () => dlg.remove());
  dlg.append(
    h('div', { class: 'dialogo__encabezado' },
      h('h2', { texto: titulo }),
      h('button', { type: 'button', 'aria-label': 'Cerrar', onclick: cerrar }, '×')),
    h('div', { class: 'dialogo__cuerpo' }, construir(cerrar)));
  document.body.append(dlg);
  dlg.showModal();
  dlg.querySelector('input, select, textarea')?.focus();
  cerrar.elemento = dlg;
  return cerrar;
}

// Confirmación de una acción. Devuelve una promesa que se cumple con true si la persona confirma.
export function confirmar(titulo, mensaje, { accion = 'Confirmar', peligro = false } = {}) {
  return new Promise((resolver) => {
    let respondio = false;
    const cerrar = dialogo(titulo, (cerrarDialogo) => [
      h('p', { texto: mensaje }),
      h('div', { class: 'dialogo__pie' },
        h('button', { class: 'boton boton--secundario', type: 'button', texto: 'Cancelar', onclick: cerrarDialogo }),
        h('button', {
          class: `boton ${peligro ? 'boton--peligro' : ''}`, type: 'button', texto: accion,
          onclick: () => { respondio = true; resolver(true); cerrarDialogo(); },
        })),
    ]);
    cerrar.elemento.addEventListener('close', () => { if (!respondio) resolver(false); });
  });
}

// ------------------------------------------------------------------ Encabezado de página y estados

export function encabezado(titulo, descripcion, ...acciones) {
  return h('div', { class: 'encabezado' },
    h('div', {}, h('h1', { texto: titulo }), descripcion ? h('p', { texto: descripcion }) : null),
    acciones.length ? h('div', { class: 'botonera' }, acciones) : null);
}

export function cargando() {
  return h('p', { class: 'cargando', texto: 'Cargando…' });
}

export function errorCarga(err) {
  return h('div', { class: 'mensaje mensaje--mora', role: 'alert', texto: err.message });
}

// ------------------------------------------------------------------ CSV (para los reportes del auditor)

export function descargarCSV(nombreArchivo, columnas, filas) {
  const celda = (v) => {
    const texto = v === null || v === undefined ? '' : String(v);
    return /[",;\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
  };
  const lineas = [columnas.map((c) => celda(c.titulo)).join(';'),
    ...filas.map((f) => columnas.map((c) => celda(f[c.clave])).join(';'))];
  // BOM + punto y coma: así Excel en español abre bien las tildes y separa las columnas
  const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const enlace = h('a', { href: URL.createObjectURL(blob), download: nombreArchivo });
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
}
