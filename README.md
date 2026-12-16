# Biblioteca — Proyecto final de Bases de Datos (Universidad del Valle)

**750006C Bases de Datos · Universidad del Valle · Grupo 08**

| Integrante | Código | Correo |
|---|---|---|
| Paulo Esteban Ordoñez Gutierrez | 2517885 | paulo.ordonez@correounivalle.edu.co |
| Yoskar Alomia Alvarado | 2521297 | yoskar.alomia@correounivalle.edu.co |
| Jorge Luis Navia López | 2519528 | jorge.luis.navia@correounivalle.edu.co |
| Anthony Alejandro Mora Melo | 2517317 | anthony.mora@correounivalle.edu.co |

Sistema de gestión de biblioteca sobre PostgreSQL 16. Esta guía deja el entorno **igual para todo el equipo**. Síganla en orden y no se salten la verificación de cada paso.

> **Idea clave:** `git pull` solo trae archivos. Cada integrante crea **su propia base de datos local** con Docker (pasos 2 y 3) y la **conecta a su pgAdmin** (paso 4). Los datos no viajan por git; los scripts sí.

---

## 0. Antes de empezar

Necesitas tener instalado y funcionando:

| Programa | Cómo comprobarlo |
|---|---|
| **Git** | Abre PowerShell (Inicio → escribe `PowerShell`) y ejecuta `git --version`. |
| **Docker Desktop** | Ábrelo y espera a que abajo a la izquierda diga **Engine running** (ballena verde). `docker --version` debe responder. |
| **pgAdmin del curso** | Es el de `entorno-docker` (contenedor `curso_pgadmin`). Se abre en el navegador en **http://localhost:5050**. Debe estar encendido: en la carpeta `entorno-docker` ejecuta `docker compose up -d` si no abre. |

---

## 1. Traer el repositorio

Abre **PowerShell** y ve a la carpeta donde quieres guardar el proyecto (ejemplo: `cd Documents`).

**Si nunca lo has descargado:**

```powershell
git clone https://github.com/jorgenavia-pzk/biblioteca_univalle.git
cd biblioteca_univalle
```

**Si ya lo tenías (de antes de la reorganización):**

```powershell
cd "C:\ruta\donde\esta\tu\biblioteca_univalle"
git status      # si tienes cambios sin guardar, haz commit o avisa al equipo ANTES del pull
git pull
```

**Verifica:** ejecuta `dir` (o `ls`). Debes ver, entre otros, `docker-compose.yml`, `README.md`, `postgres` y `salidas`.

> ⚠️ **Todos los comandos de los pasos 2, 3 y 5 se ejecutan dentro de esta carpeta**, la que contiene `docker-compose.yml`. Si PowerShell dice `no configuration file provided`, estás en la carpeta equivocada.

Para poder **subir** cambios (`git push`) el dueño del repo debe agregarte en GitHub → Settings → Collaborators.

---

## 2. Levantar tu base de datos local (una sola vez)

Con Docker Desktop encendido, en la carpeta del repo:

```powershell
docker compose up -d --wait
```

- Crea **tu propio contenedor** llamado `biblioteca_pg` (PostgreSQL en el puerto **5433** de tu computador).
- Ejecuta los scripts de `postgres/init/` en orden: el esquema `biblioteca`, la programación del Hito 4, los reportes, y las vistas, funciones y roles de la API (Hito 5).
- **Espera a que el comando devuelva el control** (puede tardar ~20 segundos). No pegues nada más hasta entonces.

**Verifica (1):** `docker ps` debe mostrar `biblioteca_pg` con estado `Up ... (healthy)`.

**Verifica (2):** deben salir **9 tablas** (`autor`, `categoria`, `ejemplar`, `libro`, `libro_autor`, `prestamo`, `rechazo_carga`, `rol`, `usuario`):

```powershell
docker compose exec postgres psql -U curso -d curso -c "\dt biblioteca.*"
```

Esta base es **independiente** de la de `entorno-docker`: no toca tus otras prácticas.

---

## 3. Cargar los datos (una sola vez)

Ejecuta **uno por uno, esperando a que termine cada uno**, en este orden:

```powershell
docker compose exec postgres psql -U curso -d curso -f /scripts/carga-libros.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/carga-lectores.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/datos-prueba.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/reportes.sql
```

**Debes ver:**

| Script | Resultado esperado |
|---|---|
| `carga-libros.sql` | `cargadas 32 / rechazadas 0` |
| `carga-lectores.sql` | `cargadas 20 / rechazadas 0` |
| `datos-prueba.sql` | `28 préstamos de prueba, 19 abiertos` |
| `reportes.sql` | 4 resultados con **21, 2, 3 y 4 filas** |

Si en `carga-*` sale `0 cargadas / N rechazadas`, ya los cargaste antes: es normal y no duplica nada.

**Usuarios de prueba:** `administrador`, `bibliotecario` y `auditor` (clave `Prueba2026*`). Cada lector entra con su documento como usuario y como clave inicial.

---

## 4. Conectar pgAdmin a tu base (una vez por computador)

La lista de servidores de pgAdmin se guarda en **tu** pgAdmin, no en git: cada integrante debe hacerlo.

**4.1** Abre pgAdmin en el navegador: **http://localhost:5050** (inicia sesión con el usuario y clave del curso).

**4.2** En el panel izquierdo (*Object Explorer*) verás `Servers` y debajo `Curso - PostgreSQL`. **Ese es el servidor del curso: no lo toques.**

**4.3** Haz **clic derecho sobre `Servers`** (el nombre de arriba, no sobre `Curso - PostgreSQL`) → **Register** → **Server…**

**4.4** Se abre una ventana con varias pestañas. Llénalas así:

**Pestaña `General`**

| Campo | Qué escribir |
|---|---|
| Name | `Biblioteca` |

**Pestaña `Connection`**

| Campo | Qué escribir |
|---|---|
| Host name/address | `host.docker.internal` |
| Port | **`5433`** ← ¡no `5432`! |
| Maintenance database | `curso` |
| Username | `curso` |
| Password | `curso` |
| Save password? | activado |

No cambies las demás pestañas. Pulsa **Save**.

> ⚠️ **El error más común es dejar el puerto en `5432`.** Con `5432` pgAdmin conecta "sin error" pero a la base **del curso**, no a la tuya, y no verás el esquema `biblioteca`. El puerto del proyecto es **5433**.

> **Si usas Podman en lugar de Docker:** el host es `host.containers.internal`. Si tu pgAdmin es una aplicación instalada en Windows (no el del navegador en el puerto 5050): host `localhost`.

**4.5 Comprueba que conectó.** Debe aparecer un servidor nuevo, **al lado** del del curso:

```
Servers
├── Curso - PostgreSQL          ← el del curso (no tocar)
└── Biblioteca                  ← el tuyo
    └── Databases → curso → Schemas → biblioteca → Tables   (9 tablas)
```

Si no ves las tablas: clic derecho sobre **Schemas** → **Refresh**.

**4.6 Cómo ejecutar consultas.**

1. Clic derecho sobre la base **`curso` que está bajo `Biblioteca`** (no la que está bajo `Curso - PostgreSQL`) → **Query Tool**.
2. Comprueba el nombre de la pestaña del editor: debe terminar en **`@Biblioteca`** (ejemplo `curso/curso@Biblioteca`). Si dice `@Curso - PostgreSQL`, cerraste en el servidor equivocado.
3. Escribe y ejecuta (botón ▶ o tecla **F5**):

```sql
SET search_path TO biblioteca, public;
SELECT * FROM reporte_morosos;
```

Debe devolver 3 filas. Con `search_path` ya puedes escribir `libro`, `usuario`, etc. sin el prefijo `biblioteca.`

> ⚠️ **El botón de abrir archivo de pgAdmin NO ve tu disco** (pgAdmin corre dentro de Docker). Para usar un `.sql` del repo: ábrelo en VS Code, copia el contenido y pégalo en el Query Tool.

> ⚠️ **No ejecutes los scripts de la carpeta `pgadmin/` ni `01_esquema.sql` desde el servidor `Curso - PostgreSQL`.** Esos scripts borran y recrean el esquema `biblioteca`. En el servidor `Biblioteca` es lo que se quiere; en el del curso, no.

---

## 5. Trabajo en equipo (cada sesión)

**Al empezar:**

```powershell
git pull
docker compose up -d --wait
```

Y abre pgAdmin (http://localhost:5050).

**Si tu base es de antes del Hito 3** (tiene `libro.categoria` y `ejemplar.estado`) y no quieres borrarla, migra sin perder datos, **una sola vez**:

```powershell
docker compose exec postgres psql -U curso -d curso -f /scripts/normalizacion.sql
```

Si ya la migraste, no la corras otra vez (falla y se deshace sola). Una base nueva no la necesita.

**Si alguien cambió `postgres/init/01_esquema.sql`:** `init/` solo corre con la base vacía, así que reinicia **tu** base y vuelve a cargar (paso 3):

```powershell
docker compose down -v      # borra solo TU base local de este proyecto
docker compose up -d --wait
```

**Para guardar tu trabajo:** escribe tus consultas como archivos `.sql` en `postgres/scripts/`, cada quien con su propio nombre (por ejemplo `taller-consultas-jorge.sql`), y súbelos:

```powershell
git add -A
git status                 # revisa qué vas a subir
git commit -m "Descripción corta de lo que hiciste"
git pull
git push
```

- Haz `git pull` antes del `git push` para evitar conflictos.
- No edites el mismo archivo que otro compañero al mismo tiempo.
- Para correr un script tuyo guardado en `postgres/scripts/`: `docker compose exec postgres psql -U curso -d curso -f /scripts/tu-archivo.sql`. Esa carpeta ya está montada en el contenedor; no hay que copiar nada.

**Taller de consultas, Parte A (esquema `tienda`):** copia `S16-tienda.sql` a `postgres/scripts/` y córrelo con el comando de arriba. Se crea el esquema `tienda` dentro de tu base `curso` de `Biblioteca`.

---

## 6. Problemas comunes

| Síntoma | Causa y arreglo |
|---|---|
| `no configuration file provided` | Estás en la carpeta equivocada. Entra a la que contiene `docker-compose.yml`. |
| `psql: connection ... socket ... failed` | El contenedor aún arrancaba. Espera al `up -d --wait` o revisa `docker compose logs postgres`. |
| `port is already allocated` (5433) | Otro programa usa ese puerto. Cambia `"5433:5432"` por `"5434:5432"` en `docker-compose.yml` y usa ese puerto en pgAdmin. |
| pgAdmin: `password authentication failed` | Revisa que el puerto sea `5433` (con `5432` se intenta entrar al servidor del curso con otra clave). Si es 5433: `docker compose exec postgres psql -U curso -d curso -c "ALTER USER curso PASSWORD 'curso';"` |
| pgAdmin: `could not translate host name` o no conecta | Prueba `host.docker.internal`; si tu pgAdmin es una app de Windows, `localhost`. Confirma con `docker ps` que `biblioteca_pg` está `Up`. |
| En pgAdmin no veo el esquema `biblioteca` | Probablemente estás viendo el servidor del curso. Abre el servidor `Biblioteca` y revisa que el puerto sea 5433. Luego *Schemas → Refresh*. |
| Cambié el esquema y no se refleja | Ver paso 5: `down -v` + `up -d --wait` + cargas. |
| `git status` muestra miles de archivos en `postgres/data/` | Falta el `.gitignore` (viene en este repo; haz `git pull`). |

---

## Estructura del repositorio

```
docker-compose.yml          contenedores del proyecto: PostgreSQL (puerto 5433) y la API (perfil "api", puerto 3000)
ENTREGABLE.md               Hito 2: mapeo, criterios, pruebas y resultados
entregas/S20/               Hito 3: NORMALIZACION.md (el documento), PARTE-A.md (mediciones), SQL de evidencia y verificación
postgres/init/              01 esquema, 02 programación, 03 reportes, 04 API, 05 roles (corren solos con la base vacía)
postgres/scripts/           cargas, datos de prueba, reportes, programación, api.sql, roles.sql y sus pruebas
postgres/scripts/datos/     CSV (semilla del curso y propios)
api/                        Hito 5: API REST (Node.js + Express + pg), documentación OpenAPI y pruebas
api/public/                 Hito 6: la interfaz gráfica (HTML, CSS y JavaScript), servida por la API en http://localhost:3000/
SUSTENTACION.md             Hito 6: guion de la demostración y preguntas de repaso
pgadmin/                    versiones de los scripts para pegar en el Query Tool
salidas/                    salidas reales de psql
```

## Lógica en la base de datos (Hito 4)

Las reglas que el esquema no puede garantizar solo (dependen de otras filas u otras tablas) viven en la base, en `postgres/scripts/programacion.sql` (copia idéntica en `postgres/init/02_programacion.sql`, así una base vacía queda creada con todo). Regla de reparto: el **trigger** impone lo que debe cumplirse siempre, entre por la puerta que entre (el procedimiento, la API de M7 o un `INSERT` a mano); el **procedimiento** es el caso de uso completo, con mensajes claros.

| Objeto | Tipo | Tabla y evento | Regla que implementa |
|---|---|---|---|
| `plazo_prestamo()` | función | — | Plazo del préstamo: 14 días (regla 3.2), escrito una sola vez |
| `max_prestamos_abiertos()` | función | — | Máximo de 3 préstamos abiertos por lector (regla 3.2) |
| `prestamos_abiertos(lector)` | función | — | Cuenta los préstamos sin devolver de un lector |
| `lector_en_mora(lector, hoy)` | función | — | Mora: préstamo abierto con `fecha_vencimiento < hoy` (misma definición de `reporte_morosos`) |
| `validar_prestamo()` + **`prestamo_validar`** | función + trigger `BEFORE` | `prestamo`, `INSERT` y `UPDATE OF id_recibe` | Lector con rol LECTOR y activo; registra y recibe un BIBLIOTECARIO; copia en condición BUENO; si el préstamo queda abierto: lector sin mora y con menos de 3 abiertos |
| `registrar_prestamo(documento, isbn, usuario)` | procedimiento | — | Caso de uso 3.1: busca lector y libro, elige la primera copia disponible, fija el vencimiento y registra el préstamo; avisa si falta lector, libro o copia |
| `registrar_devolucion(id_prestamo, usuario)` | procedimiento | — | Cierra el préstamo (fecha e id de quien recibe) y avisa si hubo retraso; la copia vuelve a figurar disponible y el lector sale de la mora por cálculo, sin columnas que mantener |

- **No hay trigger `AFTER` de mantenimiento:** el Hito 3 decidió no desnormalizar nada (`disponibles` y la mora se calculan), así que no hay dato derivado que mantener (`entregas/S20/NORMALIZACION.md`, sección 5).
- Un lector en mora **sí puede devolver**: el trigger no revalida mora ni máximo en la devolución.
- **`datos-prueba.sql` suspende `prestamo_validar` mientras carga** y lo reactiva antes del `COMMIT`: los datos de prueba construyen a propósito lectores en mora o con 3 abiertos (para los reportes) y el trigger los rechazaría.
- Pendiente fuera de este Hito: que todo libro tenga al menos un autor (`libro_autor`).

**Probar** (36 casos que deben pasar o fallar, con el resultado esperado; cada uno se deshace solo):

```powershell
docker compose exec postgres psql -U curso -d curso -f /scripts/programacion.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-programacion.sql
```

Salida en `salidas/H4-pruebas-programacion.txt`. **Evidencia** (consulta antes, operación y consulta después, con los datos del proyecto): `entregas/H4/evidencia.sql`, con salida en `salidas/H4-evidencia.txt`; al terminar de grabarla, volver a correr `datos-prueba.sql`. En pgAdmin: `pgadmin/programacion-pgadmin.sql`, `pgadmin/pruebas-programacion-pgadmin.sql`.

## API REST y roles (Hito 5)

La GUI nunca se conecta a la base: habla con una **API REST** (Node.js + Express, carpeta `api/`), y la API consulta PostgreSQL con **un rol por perfil**, ninguno superusuario. Son dos capas de control: la API decide qué perfil puede usar cada ruta, y la base decide qué puede hacer cada rol; si una ruta se programara mal, la base responde `permission denied` y la API devuelve 403.

```
GUI (navegador) ──HTTP + JSON──▶ API (api/, Express) ──SQL con el rol del perfil──▶ PostgreSQL (esquema biblioteca)
```

### Levantar la API

**1. La base.** Una base **nueva** ya queda con todo lo del Hito 5 (los scripts `04_api.sql` y `05_roles.sql` de `init/`): basta con los pasos 2 y 3 de esta guía. Si tu base es **de antes del Hito 5** y no quieres borrarla, corre una sola vez, en este orden:

```powershell
docker compose exec postgres psql -U curso -d curso -f /scripts/api.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/roles.sql
```

`roles.sql` termina mostrando los 5 roles (`superusuario: f`) y sus permisos. En pgAdmin: `pgadmin/api-pgadmin.sql` y luego `pgadmin/roles-pgadmin.sql`.

> ⚠️ **Si vuelves a correr `programacion.sql`, corre después `roles.sql`.** `CREATE OR REPLACE` devuelve los procedimientos del Hito 4 a `SECURITY INVOKER` y el bibliotecario ya no puede prestar. La API avisa al arrancar (`¡OJO! … vuelva a correr roles.sql`).

**2. La API.** En la carpeta del repo:

```powershell
docker compose up -d api          # la primera vez tarda (hace npm install dentro del contenedor)
docker compose logs -f api        # Ctrl+C para salir de los logs
```

**Verifica:** el log debe mostrar los cinco perfiles con su rol y terminar en la dirección de la API:

```
Base de datos: postgres:5432/curso
  autenticador  → g08_autenticador (superusuario: no)
  lector        → g08_lector (superusuario: no)
  bibliotecario → g08_bibliotecario (superusuario: no)
  administrador → g08_administrador (superusuario: no)
  auditor       → g08_auditor (superusuario: no)
API en http://localhost:3000 · documentación en http://localhost:3000/docs
```

**3. Probarla en el navegador:** abre **http://localhost:3000/docs** (Scalar), haz `POST /login` con una cuenta de prueba, copia el `token` de la respuesta y ponlo como *Bearer token* en la autenticación de la página. El documento OpenAPI está en `http://localhost:3000/openapi.json`.

> Sin Docker (con Node.js 20 o más instalado): en la carpeta `api/`, `npm install` y `npm start`. Por defecto se conecta a `localhost:5433/curso` (el contenedor del proyecto); se cambia con `PGHOST`, `PGPORT` y `PGDATABASE`. `npm run dev` reinicia la API al guardar (las sesiones se pierden en cada reinicio: hay que volver a hacer login).

### Cuentas de prueba

| Perfil | Usuario | Contraseña |
|---|---|---|
| Bibliotecario | `bibliotecario` | `Prueba2026*` |
| Administrador | `administrador` | `Prueba2026*` |
| Auditor | `auditor` | `Prueba2026*` |
| Lector (Valentina: 2 préstamos abiertos, uno en mora) | `1000000003` | `1000000003` |
| Cualquier lector cargado del CSV | su documento | su documento (clave inicial; se cambia con `POST /mi-cuenta/contrasena`) |

Todas se guardan con **hash bcrypt** (`$2a$10$…`): las de los datos de prueba con `crypt(…, gen_salt('bf', 10))` y las que crea la API con `bcryptjs` (costo 10). El login compara con `bcrypt.compare`, y a la base solo llega el hash.

### Roles de PostgreSQL (`postgres/scripts/roles.sql`)

| Rol | Puede | No puede |
|---|---|---|
| `g08_lector` | `SELECT` en la vista `catalogo`; `EXECUTE` en `prestamos_de` (su historial) | Leer tablas, ver otros lectores o los reportes, prestar |
| `g08_bibliotecario` | `SELECT`, `INSERT`, `UPDATE` en `libro`, `ejemplar`, `autor`, `categoria`; `INSERT`/`DELETE` en `libro_autor`; `SELECT` en `prestamo` y las vistas `catalogo`, `ejemplar_situacion`, `lectores`, `prestamos_detalle`; `EXECUTE` en `registrar_prestamo`, `registrar_devolucion` (Hito 4), `registrar_lector`, `actualizar_lector`, `cambiar_estado_lector` | `DELETE` (la baja es inactivar), `INSERT`/`UPDATE` directo en `prestamo` o `usuario`, ver hashes, reportes o cuentas |
| `g08_administrador` | `SELECT` en `usuario` **sin la columna `password`** (permiso por columna) y en `rol`; `EXECUTE` en `crear_cuenta`, `actualizar_cuenta` | Leer hashes (`SELECT *` le falla), cambiar perfiles con `UPDATE`, tocar libros, préstamos o reportes |
| `g08_auditor` | `SELECT` en las cuatro vistas `reporte_*` | Leer cualquier tabla, modificar cualquier cosa |
| `g08_autenticador` | `EXECUTE` en `cuenta_para_login` y `cambiar_contrasena` | Todo lo demás |

Decisiones (la matriz completa está al inicio de `roles.sql`):

- **`prestamo` solo se escribe con `CALL`.** Los procedimientos del Hito 4 pasan a `SECURITY DEFINER` (con `search_path` fijo) y el bibliotecario no tiene `INSERT` ni `UPDATE` sobre la tabla: las reglas de mora, máximo de 3 y roles no se pueden saltar.
- **`usuario` solo se escribe con funciones `SECURITY DEFINER`** (`postgres/scripts/api.sql`). La tabla guarda las cuatro clases de cuenta: con un `INSERT` directo, un bibliotecario podría crearse una cuenta de administrador. Las funciones fijan el perfil y rechazan una contraseña que no llegue con hash bcrypt.
- **El administrador crea cuentas de BIBLIOTECARIO y AUDITOR**, no de LECTOR (las registra el bibliotecario o la carga CSV) ni de ADMINISTRADOR.
- **No se da de baja a un lector con préstamos abiertos** (422): primero devuelve los libros.
- **Ningún perfil lee la columna `password`:** el login la lee con `cuenta_para_login`, que solo puede ejecutar `g08_autenticador`.
- Se quitó a `PUBLIC` el `EXECUTE` sobre todas las rutinas del esquema: cada una la ejecuta solo el rol que la necesita.
- Las cargas CSV del Hito 2 siguen siendo scripts que corre `curso`; no se exponen en la API.

**Contraseñas de los roles (solo de desarrollo):** `g08_lector` → `lector-g08-2026`, `g08_bibliotecario` → `bibliotecario-g08-2026`, `g08_administrador` → `administrador-g08-2026`, `g08_auditor` → `auditor-g08-2026`, `g08_autenticador` → `autenticador-g08-2026`. La API las lee de las variables `DB_CLAVE_LECTOR`, `DB_CLAVE_BIBLIOTECARIO`, `DB_CLAVE_ADMINISTRADOR`, `DB_CLAVE_AUDITOR` y `DB_CLAVE_AUTENTICADOR`, con esos valores por defecto.

### Endpoints

| Método | Ruta | Perfil | Qué hace en la base |
|---|---|---|---|
| `POST` | `/login` | (cualquiera) | `cuenta_para_login` (rol autenticador) + `bcrypt.compare`; devuelve el token |
| `POST` | `/logout` | cualquier sesión | Cierra la sesión (el token deja de servir) |
| `GET` | `/sesion` | cualquier sesión | Perfil y datos de la sesión actual |
| `POST` | `/mi-cuenta/contrasena` | cualquier sesión | Verifica la actual con bcrypt y guarda el hash nuevo (`cambiar_contrasena`) |
| `GET` | `/libros?q=&categoria=&disponibles=` | lector, bibliotecario | `SELECT` en la vista `catalogo` (el lector solo ve activos) |
| `GET` | `/libros/{isbn}` | lector, bibliotecario | `catalogo`; al bibliotecario también sus copias (`ejemplar_situacion`) |
| `POST` | `/libros` | bibliotecario | En una transacción: `categoria`, `libro`, `autor`, `libro_autor`, `ejemplar` |
| `PUT` | `/libros/{isbn}` | bibliotecario | `UPDATE libro` y reemplaza los autores |
| `DELETE` | `/libros/{isbn}` | bibliotecario | `UPDATE libro SET activo = false` (baja = inactivar) |
| `PATCH` | `/libros/{isbn}` | bibliotecario | Reactivar o inactivar (`activo`) |
| `POST` | `/libros/{isbn}/ejemplares` | bibliotecario | `INSERT INTO ejemplar` (copias nuevas) |
| `PATCH` | `/libros/{isbn}/ejemplares/{numero}` | bibliotecario | `UPDATE ejemplar SET condicion` (BUENO, DANADO, PERDIDO) |
| `GET` | `/lectores?q=&en_mora=&activo=` | bibliotecario | `SELECT` en la vista `lectores` |
| `GET` | `/lectores/{documento}` | bibliotecario | Vista `lectores` |
| `GET` | `/lectores/{documento}/prestamos` | bibliotecario | Vista `prestamos_detalle` |
| `POST` | `/lectores` | bibliotecario | `registrar_lector` (clave inicial = documento, con hash) |
| `PUT` | `/lectores/{documento}` | bibliotecario | `actualizar_lector` |
| `DELETE` | `/lectores/{documento}` | bibliotecario | `cambiar_estado_lector(documento, false)` (baja = inactivar) |
| `PATCH` | `/lectores/{documento}` | bibliotecario | `cambiar_estado_lector` (reactivar o inactivar) |
| `GET` | `/prestamos?abiertos=&en_mora=&documento=&isbn=` | bibliotecario | Vista `prestamos_detalle` |
| `GET` | `/prestamos/{id}` | bibliotecario | Vista `prestamos_detalle` |
| `POST` | `/prestamos` | bibliotecario | `CALL registrar_prestamo` (Hito 4) |
| `POST` | `/prestamos/{id}/devolucion` | bibliotecario | `CALL registrar_devolucion` (Hito 4) |
| `GET` | `/mis-prestamos` | lector | `prestamos_de(documento de la sesión)`; nunca un documento de la URL |
| `GET` | `/reportes` | auditor | Lista de los cuatro reportes |
| `GET` | `/reportes/{nombre}` | auditor | `SELECT` en la vista `reporte_*` (nombre de una lista blanca, nunca del cliente) |
| `GET` | `/cuentas?perfil=` | administrador | `usuario` por columnas (sin `password`) |
| `GET` | `/cuentas/{id}` | administrador | `usuario` por columnas |
| `POST` | `/cuentas` | administrador | `crear_cuenta` (bibliotecario o auditor; contraseña ≥ 8 caracteres, con hash) |
| `PATCH` | `/cuentas/{id}` | administrador | `actualizar_cuenta` (activar, desactivar o contraseña nueva) |

Los nombres de reporte son `libros-mas-prestados`, `lectores-que-mas-leen`, `morosos` y `prestamos-en-mora`. Toda consulta usa parámetros (`$1`, `$2`…): la búsqueda `' OR true --` devuelve cero libros.

**Errores de la base → HTTP** (`api/src/errores.js`): `RAISE EXCEPTION` de un procedimiento o trigger (`P0001`) → **422** con su mensaje (por ejemplo, *El lector … está en mora*); dato repetido (`23505`) → **409**; `CHECK`, `NOT NULL` o formato (`23514`, `23502`, `22P02`) → **400**; permiso negado por la base (`42501`) → **403**; cualquier otro → **500** sin detalles para el cliente. Además: sin token → **401**; perfil que no puede usar la ruta → **403**; no existe → **404**.

### Pruebas y evidencia

| Prueba | Cómo se corre | Salida |
|---|---|---|
| Permisos de los 5 roles: 43 casos que deben pasar o fallar con `permission denied`, incluido el trigger del Hito 4 disparado por `g08_bibliotecario` | `docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-permisos.sql` | `salidas/H5-pruebas-permisos.txt` |
| API completa: 90 peticiones por perfil, cada una con el código esperado (200, 201, 204, 400, 401, 403, 404, 409, 422) | `docker compose exec api npm test` | Guardarla con `docker compose exec api sh -c "npm test > pruebas/H5-pruebas-api.txt"` (queda en `api/pruebas/`) |
| Colección para VS Code (extensión REST Client) | Abrir `api/pruebas.http` | — |

La batería de la API crea datos con un sufijo único (un lector, un libro, una cuenta y un préstamo que luego devuelve), así que se puede repetir. Al terminar, `datos-prueba.sql` deja los préstamos y los reportes como al principio.

### Respaldo y restauración

```powershell
# 1. respaldo del esquema en formato propio, dentro del contenedor
docker compose exec postgres pg_dump -U curso -d curso -n biblioteca -Fc -f /tmp/biblioteca.dump
# 2. restaurarlo en otra base para comprobar que sirve, y comparar los conteos con la base original
docker compose exec postgres psql -U curso -d curso -c "CREATE DATABASE copia;"
docker compose exec postgres pg_restore -U curso -d copia /tmp/biblioteca.dump
docker compose exec postgres psql -U curso -d copia -c "SELECT (SELECT count(*) FROM biblioteca.libro) AS libros, (SELECT count(*) FROM biblioteca.usuario) AS usuarios, (SELECT count(*) FROM biblioteca.prestamo) AS prestamos;"
docker compose exec postgres psql -U curso -d curso -c "SELECT (SELECT count(*) FROM biblioteca.libro) AS libros, (SELECT count(*) FROM biblioteca.usuario) AS usuarios, (SELECT count(*) FROM biblioteca.prestamo) AS prestamos;"
docker compose exec postgres psql -U curso -d curso -c "DROP DATABASE copia;"
# 3. traer el archivo al computador (no se sube a git: *.dump está en .gitignore)
docker compose cp postgres:/tmp/biblioteca.dump ./biblioteca.dump
```

Se hace dentro del contenedor a propósito: en PowerShell, `> archivo` daña un archivo binario y `< archivo` no existe.

El respaldo trae tablas, datos, vistas, funciones, triggers y los `GRANT`, pero **no los roles** (son del servidor, no de la base): en otro servidor los `GRANT` fallarían si antes no se corre `roles.sql`.

### Estructura de la API

```
api/
├── package.json            dependencias (express, pg, bcryptjs, swagger-jsdoc) y scripts start, dev, test
├── src/
│   ├── servidor.js         arranque: verifica los roles y levanta la API
│   ├── app.js              Express: JSON, /docs, /openapi.json, rutas, 404 y errores
│   ├── db.js               un pool por perfil (roles g08_*), transacciones por una sola conexión
│   ├── auth.js             login con bcrypt, sesiones con token, requiere(perfil)
│   ├── errores.js          SQLSTATE → código HTTP
│   ├── validar.js          chequeos de forma de la petición (400)
│   ├── openapi.js          definición OpenAPI y página de Scalar
│   └── rutas/              sesion, libros, lectores, prestamos, reportes, cuentas (cada ruta con su comentario @openapi)
├── public/                 la GUI (Hito 6): la sirve la misma API en http://localhost:3000/
├── pruebas/probar-api.mjs  batería automática (npm test)
└── pruebas.http            colección para REST Client
```

## Interfaz gráfica (Hito 6)

La GUI es una aplicación web hecha con HTML, CSS y JavaScript del navegador (módulos ES), sin frameworks ni paso de compilación. Vive en `api/public/` y la sirve la misma API, así que **no hay que instalar nada más**: si la API está arriba, la GUI también.

```
Navegador (api/public) ──fetch: HTTP + JSON + token──▶ API (Express) ──rol del perfil──▶ PostgreSQL
```

- **La GUI no tiene credenciales de la base.** Solo conoce la dirección de la API. Para cada acción hace un `fetch` a un endpoint del Hito 5 con el token de la sesión en el encabezado `Authorization: Bearer …`.
- **El token se guarda en `sessionStorage`**: se borra al cerrar la pestaña. Si la API responde 401 (sesión cerrada o vencida), la GUI vuelve sola al inicio de sesión.
- **El menú de cada perfil es solo comodidad, no seguridad.** Si un lector escribe a mano `#/cuentas`, la API responde 403 y la GUI muestra ese mensaje. Quien decide es la API (perfil por ruta) y, detrás, la base (permisos del rol).
- **Las reglas del negocio las aplica la base, no la GUI.** Si el préstamo no se puede hacer (lector en mora, ya tiene 3 libros, está dado de baja, no quedan copias), el trigger del Hito 4 lo rechaza, la API responde 422 y la GUI muestra el mensaje de la base tal cual.
- **Todo texto que llega de la API se pinta como texto** (`textContent`, nunca `innerHTML`): un título de libro con `<script>` se ve como texto y no se ejecuta.

### Abrirla

```powershell
docker compose up -d postgres
docker compose up -d api
```

Abre **http://localhost:3000** en el navegador. En la pantalla de inicio, **Cuentas de prueba** rellena el formulario con la cuenta de cada perfil (son las de la tabla de arriba). Si después de un `git pull` la página se ve como antes, recárgala con **Ctrl + F5**.

### Qué puede hacer cada perfil

| Perfil | Pantallas | Qué hace |
|---|---|---|
| Lector | Catálogo, Mis préstamos | Busca libros (título, autor o ISBN, por categoría, solo disponibles), ve sus préstamos con el estado de cada uno y un aviso si tiene alguno en mora. |
| Bibliotecario | Préstamos, Libros, Lectores | Presta y recibe devoluciones (pestañas Abiertos, En mora, Devueltos, Todos; búsqueda por documento o ISBN). Agrega y edita libros, agrega copias, cambia la condición de una copia (buena, dañada, perdida), da de baja y reactiva. Registra, edita, da de baja y reactiva lectores, y ve el historial de cada uno. |
| Administrador | Cuentas | Crea cuentas de bibliotecario y de auditor, les pone una contraseña nueva, las desactiva y las reactiva. |
| Auditor | Reportes | Ve los 4 reportes calculados en el momento, los descarga en CSV (se abre en Excel) y los imprime. |
| Todos | Mi contraseña | Cambian su propia contraseña. |

### Pruebas de la GUI

`api/pruebas/H6-pruebas-gui.md` tiene los 51 casos que se probaron en el navegador, por perfil, con el resultado esperado de cada uno. Incluyen los rechazos de la base (préstamo a un lector en mora, baja de un lector con préstamos abiertos), los errores 400, 403 y 409 mostrados en pantalla, la búsqueda `' OR true --` y el cierre de sesión desde la API. La batería de la API (`docker compose exec api npm test`) sigue en 90 de 90.

### Estructura de la GUI

```
api/public/
├── index.html              la única página: carga css/app.css y js/app.js
├── css/app.css             estilos (colores, tablas, sellos de estado, formularios, vista de celular, impresión)
├── img/icono.svg           ícono de la pestaña
└── js/
    ├── api.js              fetch a la API: token, errores (ErrorApi con el código HTTP) y sesión
    ├── ui.js               piezas comunes: tablas, formularios, diálogos, avisos, fechas, CSV
    ├── app.js              arranque: inicio de sesión, menú del perfil y rutas (#/libros, #/lectores/123…)
    └── vistas/             una pantalla por archivo: login, catalogo, mis-prestamos, prestamos,
                            libros, lectores, cuentas, reportes, mi-cuenta
```

### Si algo falla

| Síntoma | Qué hacer |
|---|---|
| El navegador dice que no puede abrir `localhost:3000` | La API no está arriba: `docker compose up -d api` y revisa `docker compose logs api`. |
| Sale *No se pudo conectar con la API* | La API se cayó mientras la página estaba abierta: igual que arriba, y recarga. |
| *Usuario o contraseña incorrectos* con una cuenta de prueba | La base no tiene los datos de prueba: corre `datos-prueba.sql` (paso 3). |
| La página se ve como una versión vieja | **Ctrl + F5**. |
| Los préstamos de prueba ya no coinciden con lo esperado | `docker compose exec postgres psql -U curso -d curso -f /scripts/datos-prueba.sql` los deja como al principio. |
