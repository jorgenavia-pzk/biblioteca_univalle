# Hito 6 · Pruebas de la interfaz gráfica

Pruebas hechas en el navegador (Chromium) sobre http://localhost:3000, con la base recién cargada (pasos 2 y 3 del README) y los datos de prueba. Cada caso se hace en la pantalla, como lo haría un usuario. Se puede repetir a mano en este orden. Los datos nuevos (lector, libro, cuenta) llevan un número distinto en cada corrida para no chocar con los de la anterior.

**Resultado: 51 de 51 casos pasaron, sin errores de JavaScript en la consola del navegador.** La batería de la API (`npm test`) sigue en 90 de 90 después de los cambios.

Las cifras de "En mora" y de los reportes son las de `datos-prueba.sql`. Si ya se hicieron préstamos o devoluciones a mano, se recuperan corriendo ese script otra vez.

## Inicio de sesión

| # | Qué se hace | Qué debe pasar | Resultado |
|---|---|---|---|
| 1 | `bibliotecario` con una contraseña equivocada | Sale *Usuario o contraseña incorrectos* (401 de la API) | Pasó |
| 2 | Abrir **Cuentas de prueba** y elegir bibliotecario | Se rellenan usuario y contraseña | Pasó |
| 3 | Entrar como bibliotecario | Abre **Préstamos** (`#/prestamos`) | Pasó |
| 4 | Ver el menú | Solo Préstamos, Libros y Lectores | Pasó |

## Bibliotecario: préstamos

| # | Qué se hace | Qué debe pasar | Resultado |
|---|---|---|---|
| 5 | Prestar a Camila (`1000000005`) el ISBN `9780000000009` | La base lo rechaza: *El lector … está en mora* (422, mensaje del trigger), dentro del formulario | Pasó |
| 6 | Prestar a Sebastián (`1000000006`) el ISBN `978-0000000008` (con guion) | *Préstamo N registrado: "El Aleph"* | Pasó |
| 7 | Ver la pestaña Abiertos | El préstamo nuevo aparece en la lista | Pasó |
| 8 | **Registrar devolución** en ese préstamo | Pide confirmación y muestra el título | Pasó |
| 9 | Confirmar | *Devolución registrada* | Pasó |
| 10 | Pestaña **En mora** | 4 préstamos | Pasó |
| 11 | Buscar `1000000004` en En mora | 2 préstamos (Juan David) | Pasó |

## Bibliotecario: lectores

| # | Qué se hace | Qué debe pasar | Resultado |
|---|---|---|---|
| 12 | Abrir **Lectores** | Lista de lectores activos con su total | Pasó |
| 13 | **Registrar lector** (Laura Ríos Mejía, documento nuevo) | Se abre su ficha | Pasó |
| 14 | Teléfono escrito como `(300) 100-0099` | Queda guardado `3001000099` | Pasó |
| 15 | Registrar otro lector con el mismo correo en mayúsculas | *Ya existe un usuario con ese correo* (409), dentro del formulario | Pasó |
| 16 | **Editar datos**: nombres → Laura Sofía | El título de la ficha cambia | Pasó |
| 17 | **Prestar un libro** desde la ficha | El formulario trae el documento puesto | Pasó |
| 18 | Prestar el ISBN `9780000000032` | El préstamo aparece en su historial como Abierto | Pasó |
| 19 | **Dar de baja** con ese préstamo abierto | La base lo rechaza: tiene préstamo(s) abierto(s) (422) | Pasó |
| 20 | Registrar la devolución y dar de baja otra vez | Queda *dado de baja* | Pasó |
| 21 | **Reactivar** | Vuelve a Activo | Pasó |

## Bibliotecario: libros

| # | Qué se hace | Qué debe pasar | Resultado |
|---|---|---|---|
| 22 | **Agregar libro** (ISBN nuevo con guion, categoría `novela`, 2 copias) | Se abre su ficha con 2 copias | Pasó |
| 23 | Copia 1 → **Dañada** | Disponibles pasa a 1 de 2 | Pasó |
| 24 | Agregar 2 copias | 3 de 4 disponibles | Pasó |
| 25 | **Editar datos** | Los autores salen uno por línea | Pasó |
| 26 | Agregar un segundo autor | La ficha muestra los dos | Pasó |
| 27 | **Dar de baja** el libro | Queda Inactivo | Pasó |
| 28 | Lista de libros, Estado: Dados de baja | El libro aparece | Pasó |
| 29 | **Reactivar** | Vuelve a Activo | Pasó |
| 30 | **Cerrar sesión** | Vuelve al inicio de sesión | Pasó |

## Lector

| # | Qué se hace | Qué debe pasar | Resultado |
|---|---|---|---|
| 31 | Entrar con el documento de Laura como usuario y contraseña | Abre **Catálogo** | Pasó |
| 32 | Ver el menú | Solo Catálogo y Mis préstamos | Pasó |
| 33 | Ver el total del catálogo | El mismo número de libros activos que ve el bibliotecario (los dados de baja no salen) | Pasó |
| 34 | Buscar `borges` | 2 libros | Pasó |
| 35 | Buscar `' OR true --` | 0 libros (la consulta usa parámetros) | Pasó |
| 36 | **Mis préstamos** | El préstamo devuelto aparece con su sello | Pasó |
| 37 | Escribir a mano `#/cuentas` | La API responde 403 y la pantalla lo dice | Pasó |
| 38 | **Mi contraseña** con una confirmación distinta | *Las dos contraseñas nuevas no coinciden*; no se envía | Pasó |
| 39 | Cambiarla bien | *Contraseña cambiada* | Pasó |
| 40 | Cerrar sesión y entrar con la nueva | Entra | Pasó |
| 41 | Entrar como Valentina (`1000000003`) → Mis préstamos | Aviso rojo: 1 préstamo en mora, 16 días | Pasó |

## Administrador

| # | Qué se hace | Qué debe pasar | Resultado |
|---|---|---|---|
| 42 | Entrar como administrador | Abre **Cuentas** | Pasó |
| 43 | **Crear cuenta** de auditor con contraseña `corta` | El formulario pide mínimo 8 caracteres. Enviado sin esa validación del navegador, la API responde 400: *al menos 8 caracteres* | Pasó |
| 44 | Con una contraseña válida | La cuenta aparece en la lista | Pasó |
| 45 | **Desactivar** esa cuenta | Queda Desactivada | Pasó |
| 46 | Mostrar: Lectores | Sin botones; *La gestiona el bibliotecario* | Pasó |

## Auditor

| # | Qué se hace | Qué debe pasar | Resultado |
|---|---|---|---|
| 47 | Entrar como auditor | Abre **Reportes** | Pasó |
| 48 | Pestaña Lectores en mora | 3 filas | Pasó |
| 49 | Pestaña Préstamos en mora | 4 filas | Pasó |
| 50 | **Descargar CSV** | Baja `prestamos-en-mora-….csv` con las 4 filas (se abre en Excel con tildes) | Pasó |

## Sesión

| # | Qué se hace | Qué debe pasar | Resultado |
|---|---|---|---|
| 51 | Con la sesión abierta, cerrarla desde la API (`POST /logout` con el mismo token) y luego tocar el menú | La API responde 401 y la GUI vuelve al inicio con *Su sesión terminó* | Pasó |

## También se revisó

- Vista de celular (390 px de ancho): el menú baja a una segunda fila, los formularios ocupan todo el ancho y las tablas se desplazan de lado.
- Teclado: todos los botones y enlaces se alcanzan con Tab y tienen un borde visible al enfocarlos. Los diálogos se cierran con Esc.
- Impresión de un reporte: salen el título y la tabla, sin la barra, las pestañas ni los botones.
