# Sustentación del proyecto · Grupo 08

Guion para mostrar el sistema de biblioteca de punta a punta (unos 15 minutos) y repaso de las preguntas más probables. La idea que hay que transmitir en toda la sustentación:

> **Las reglas viven en la base de datos.** La GUI solo muestra y la API solo traduce. El modelo y la normalización evitan datos que se contradigan, los triggers imponen las reglas del préstamo, los roles limitan lo que cada perfil puede tocar, y la GUI nunca habla con la base.

```
Navegador (GUI, api/public) ──fetch + token──▶ API (Express) ──rol g08_* del perfil──▶ PostgreSQL 16 (esquema biblioteca)
```

## Antes de empezar

**El día anterior** (en el computador que va a compartir pantalla):

```powershell
cd C:\ruta\de\biblioteca_univalle
git pull
docker compose up -d --wait
docker compose up -d api
```

Abrir http://localhost:3000 y entrar con cada perfil una vez para confirmar que todo carga.

**Quince minutos antes:**

1. Abrir Docker Desktop y esperar a que diga *Engine running*.
2. `docker compose up -d api` (levanta también la base).
3. Dejar los préstamos de prueba como al principio. Así las cifras de la demostración son las de este guion:
   ```powershell
   docker compose exec postgres psql -U curso -d curso -f /scripts/datos-prueba.sql
   ```
4. Dejar abiertas tres pestañas del navegador: **http://localhost:3000** (la GUI), **http://localhost:3000/docs** (la API) y este archivo en GitHub. Dejar también una ventana de PowerShell en la carpeta del repo.
5. Zoom del navegador al 125 % para que se lea en la videollamada. Cerrar notificaciones.

Cuentas: `bibliotecario`, `administrador` y `auditor` con `Prueba2026*`. Lectores: su documento como usuario y contraseña. En la pantalla de inicio, **Cuentas de prueba** las rellena.

## Guion de la demostración

Son cuatro partes de 3 o 4 minutos; cada integrante puede tomar una. Cada parte dice qué mostrar en la pantalla y qué explicar.

### Parte 1 · Modelo, esquema y normalización (3 min)

**Mostrar:** el `README` en GitHub (estructura del repositorio) y, en pgAdmin, las tablas del esquema `biblioteca`.

**Explicar:**
- El proyecto se construyó por hitos: modelo E-R → esquema relacional y carga desde CSV → normalización → triggers y procedimientos → roles y API REST → esta interfaz.
- Hay 8 tablas: `rol`, `usuario`, `autor`, `categoria`, `libro`, `libro_autor`, `ejemplar` y `prestamo`. Todas están en **FNBC**: todo determinante es clave candidata.
- En la normalización (Hito 3) aparecieron cuatro problemas que no eran de forma normal sino de **datos derivados**. Se corrigieron así:
  - La categoría pasó a ser una tabla propia, para que "Novela" y "novela " no sean dos categorías distintas.
  - El correo es único **sin distinguir mayúsculas**.
  - La copia ya no guarda "PRESTADO". Esa situación se calcula desde los préstamos abiertos, y la copia solo guarda su condición física (buena, dañada, perdida).
  - Un **índice único parcial** impide que una copia tenga dos préstamos abiertos.
- No se desnormalizó nada. Los libros disponibles y la mora se calculan, y con un índice parcial la consulta pasó de 16 ms a 2,3 ms sobre 300 mil préstamos.

### Parte 2 · El préstamo y las reglas de la base (4 min)

**Mostrar en la GUI**, como `bibliotecario`, en **Préstamos**:

1. Prestar a **Camila** (`1000000005`) el libro `9780000000009` (*Don Quijote*). Sale en rojo: *El lector … está en mora*.
   - **Explicar:** ese mensaje no lo escribió la GUI ni la API. Lo lanzó el **trigger `prestamo_validar`** de la base (Hito 4) con `RAISE EXCEPTION`. La API lo convierte en un **422** y la GUI lo muestra tal cual. La regla se cumple aunque alguien intente el `INSERT` a mano.
2. Prestar a **Sebastián** (`1000000006`) el mismo libro. Sale *Préstamo N registrado*. La GUI llamó a `POST /prestamos` y la API ejecutó el **procedimiento `registrar_prestamo`**, que busca la primera copia disponible y fija el vencimiento a 14 días.
3. Abrir el libro en **Libros** y mostrar que *Disponibles* bajó en uno y que la copia aparece "Prestada". Nadie actualizó un contador: se calcula.
4. Volver a **Préstamos**, pulsar **Registrar devolución** en ese préstamo y confirmar. La API ejecutó `registrar_devolucion`, y la copia vuelve a figurar disponible. Un lector en mora también puede devolver: el trigger no revisa la mora en la devolución.
5. Pestaña **En mora**: 4 préstamos, con los días de mora calculados desde las fechas.

**Reglas que hace cumplir la base:** el lector no puede estar en mora, puede tener máximo 3 libros abiertos, debe estar activo, la copia debe estar en buena condición, y quien registra debe ser bibliotecario.

### Parte 3 · Seguridad: perfiles, roles y permisos (4 min)

**Mostrar en la GUI:**

1. Cerrar sesión y entrar como **Valentina** (`1000000003`). En **Mis préstamos** aparece el aviso rojo de mora. El menú de un lector solo tiene Catálogo y Mis préstamos.
2. Escribir a mano en la barra de direcciones `localhost:3000/#/cuentas`. Sale *El perfil lector no puede usar esta ruta*.
   - **Explicar:** esconder el menú es comodidad. La seguridad la pone la API (403) y, detrás, la base.
3. En **Catálogo**, buscar `' OR true --` → 0 libros. Toda consulta usa parámetros (`$1`, `$2`), así que no hay inyección SQL.
4. Entrar como `administrador` y crear una cuenta de auditor. En *Perfil* solo aparecen Bibliotecario y Auditor: el administrador no crea lectores ni administradores, y la función `crear_cuenta` de la base también lo impide.

**Mostrar en PowerShell** la segunda barrera: aunque la API tuviera un error, la base no deja que un rol haga lo que no le toca.

```powershell
docker compose exec postgres psql -U g08_administrador -d curso -c "SELECT password FROM biblioteca.usuario LIMIT 1;"
# ERROR:  permission denied for table usuario      (permiso por columna: ve las cuentas, no los hashes)

docker compose exec postgres psql -U g08_bibliotecario -d curso -c "INSERT INTO biblioteca.prestamo (id_lector) VALUES (1);"
# ERROR:  permission denied for table prestamo     (solo puede prestar con CALL registrar_prestamo)

docker compose exec postgres psql -U curso -d curso -c "SELECT rolname, rolsuper FROM pg_roles WHERE rolname LIKE 'g08_%';"
# los 5 roles, ninguno superusuario
```

**Explicar:** la API se conecta con **un rol por perfil** (`g08_lector`, `g08_bibliotecario`, `g08_administrador`, `g08_auditor` y `g08_autenticador`), nunca como `curso`. Los procedimientos son `SECURITY DEFINER` y se quitó el `EXECUTE` a `PUBLIC`. Las contraseñas se guardan con **hash bcrypt**, y ningún perfil puede leer esa columna: solo el login, con una función que ejecuta `g08_autenticador`.

### Parte 4 · Reportes, API y pruebas (3 min)

**Mostrar:**

1. Entrar como `auditor`. Abrir los 4 reportes (*Préstamos en mora*: 4 filas con correo y teléfono), **Descargar CSV** y abrirlo en Excel.
   - **Explicar:** los reportes son **vistas** (`reporte_*`) calculadas en el momento. El rol `g08_auditor` solo puede leer esas cuatro vistas.
2. Pestaña **/docs**: la documentación **OpenAPI** de la API, con cada endpoint, sus parámetros y los códigos que devuelve (200, 201, 400, 401, 403, 404, 409, 422).
3. Cerrar con las pruebas:

| Qué se prueba | Casos | Dónde está |
|---|---|---|
| Triggers y procedimientos (Hito 4) | 36 | `postgres/scripts/pruebas-programacion.sql` |
| Permisos de los 5 roles (Hito 5) | 43 | `salidas/H5-pruebas-permisos.txt` |
| API, por perfil y código HTTP (Hito 5) | 90 | `docker compose exec api npm test` |
| Interfaz, por perfil (Hito 6) | 51 | `api/pruebas/H6-pruebas-gui.md` |

## Preguntas probables

**¿Por qué la GUI no se conecta directo a PostgreSQL?**
Porque tendría que llevar las credenciales de la base al navegador, y cualquiera podría verlas y conectarse. La GUI solo conoce la dirección de la API. La API guarda las claves de los roles y decide qué perfil puede usar cada ruta.

**Si ya está la API, ¿para qué los roles en la base? ¿No es repetir?**
Son dos barreras. Si una ruta de la API se programara mal, la base igual respondería `permission denied`. Por ejemplo, el bibliotecario no tiene `INSERT` sobre `prestamo`: solo puede prestar con el procedimiento, que no se salta las reglas.

**¿Por qué la regla de mora está en un trigger y no en la API o en la GUI?**
Porque el trigger se cumple entre por donde entre el dato: la API, pgAdmin o un script. Si estuviera en la GUI, bastaría con llamar a la API directo para saltarla.

**¿Qué diferencia hay entre el trigger y el procedimiento?**
El trigger (`BEFORE INSERT` sobre `prestamo`) impone lo que debe cumplirse siempre. El procedimiento es el caso de uso completo: busca el lector y el libro, elige la copia, fija la fecha y da mensajes claros.

**¿Cómo se sabe si un lector está en mora? ¿Hay una columna?**
No. Está en mora si tiene un préstamo abierto con `fecha_vencimiento < CURRENT_DATE`. Se calcula, así que nunca queda desactualizado, y al devolver el libro sale de la mora sin que nadie actualice nada.

**¿Por qué `disponibles` no se guarda en `libro`, si sería más rápido?**
Se midió en la parte A del Hito 3. Con un índice parcial sobre los préstamos abiertos la consulta baja a 2,3 ms. Guardar la columna solo ganaba 2 ms más y abría el riesgo de que el número mintiera. En una prueba quedó un libro con 3 disponibles guardados y 2 reales.

**¿En qué forma normal está el esquema?**
En FNBC: en cada tabla, todo determinante es clave candidata. `usuario` tiene cuatro claves candidatas (id, documento, correo y usuario) y aun así cumple, porque cada determinante es una de ellas.

**¿Qué pasa si dos bibliotecarios prestan la última copia al mismo tiempo?**
El índice único parcial `prestamo (id_libro, numero_copia) WHERE fecha_devolucion IS NULL` solo deja un préstamo abierto por copia. El segundo `INSERT` falla con `unique_violation` y la API responde 409.

**¿Cómo se guardan las contraseñas?**
Con hash bcrypt (costo 10). El login compara con `bcrypt.compare` y a la base solo llega el hash. Las funciones que crean cuentas rechazan una contraseña que no llegue con hash.

**¿Cómo evitan la inyección SQL?**
Todas las consultas de la API usan parámetros (`$1`, `$2`…), nunca texto pegado. La búsqueda `' OR true --` devuelve 0 libros.

**¿Y si un nombre trae código HTML o JavaScript?**
La GUI pone todo lo que llega de la API con `textContent`, nunca con `innerHTML`. Se ve como texto y no se ejecuta.

**¿Qué hace la GUI si la sesión se cierra (en otra pestaña, o porque la API se reinició)?**
La API responde 401, la GUI borra el token y vuelve al inicio de sesión con el aviso *Su sesión terminó*. Las sesiones viven en la memoria de la API, y el token se guarda en `sessionStorage`, así que se borra al cerrar la pestaña.

**¿Por qué dar de baja no borra el libro o el lector?**
Porque tienen préstamos en el historial y los reportes los necesitan. La baja marca `activo = false`, y ningún rol tiene `DELETE` sobre libros, lectores ni préstamos. Un lector con préstamos abiertos no se puede dar de baja: primero devuelve los libros.

**¿Cómo se respalda la base?**
Con `pg_dump` en formato propio y `pg_restore` en otra base, comparando los conteos. Los pasos están en el README, sección *Respaldo y restauración*. El respaldo no trae los roles, porque son del servidor: en otro servidor primero se corre `roles.sql`.

**¿Qué haría distinto con más tiempo?**
Que todo libro tenga al menos un autor (quedó pendiente desde el Hito 4), vencer las sesiones por tiempo y paginar las listas largas.

## Si algo falla en vivo

| Problema | Qué hacer |
|---|---|
| `localhost:3000` no abre | `docker compose up -d api` y esperar unos segundos. Si sigue igual, revisar `docker compose logs api`. |
| Una cuenta de prueba no entra | Correr `datos-prueba.sql` (paso 3 de *Antes de empezar*). |
| Las cifras no coinciden con el guion | Alguien prestó o devolvió algo antes: correr `datos-prueba.sql`. |
| No hay tiempo para todo | Lo mínimo es la Parte 2 (el trigger rechazando a Camila) y los dos comandos de `permission denied` de la Parte 3. |
