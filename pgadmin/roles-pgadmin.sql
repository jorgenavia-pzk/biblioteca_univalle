-- VERSION PGADMIN (Query Tool): roles g08_* y permisos (Hito 5). Corre DESPUÉS de api-pgadmin.sql.
-- roles.sql — Hito 5: un rol de PostgreSQL por perfil, con el mínimo privilegio (S24 sección 3, S25 parte B)
-- Uso (desde la raíz del repo), DESPUÉS de programacion.sql, reportes.sql y api.sql:
--   docker compose exec postgres psql -U curso -d curso -f /scripts/roles.sql
-- Se puede correr cuantas veces se quiera: primero borra los roles g08_* y luego los crea de nuevo.
-- Copia idéntica en postgres/init/05_roles.sql (va de último: los roles son del servidor y los permisos necesitan
-- que ya existan las tablas, las vistas y las funciones).
--
-- OJO: si se vuelve a correr programacion.sql o api.sql, hay que volver a correr este archivo. CREATE OR REPLACE
-- conserva los GRANT, pero devuelve los procedimientos del Hito 4 a SECURITY INVOKER y las rutinas nuevas nacen
-- ejecutables por PUBLIC.
--
-- MATRIZ DE PERMISOS (esquema biblioteca). Celda vacía = sin privilegio, a propósito.
--
-- | Objeto                              | lector  | bibliotecario          | administrador          | auditor | autenticador |
-- |-------------------------------------|---------|------------------------|------------------------|---------|--------------|
-- | libro, ejemplar, autor, categoria   |         | SELECT, INSERT, UPDATE |                        |         |              |
-- | libro_autor                         |         | SELECT, INSERT, DELETE |                        |         |              |
-- | prestamo                            |         | SELECT                 |                        |         |              |
-- | usuario                             |         |                        | SELECT (sin password)  |         |              |
-- | rol                                 |         |                        | SELECT                 |         |              |
-- | rechazo_carga                       |         |                        |                        |         |              |
-- | vista catalogo                      | SELECT  | SELECT                 |                        |         |              |
-- | vistas ejemplar_situacion,          |         | SELECT                 |                        |         |              |
-- |   lectores, prestamos_detalle       |         |                        |                        |         |              |
-- | vistas reporte_* (los 4 reportes)   |         |                        |                        | SELECT  |              |
-- | registrar_prestamo, registrar_devolucion (Hito 4) | | EXECUTE (DEFINER)  |                        |         |              |
-- | registrar_lector, actualizar_lector,|         | EXECUTE (DEFINER)      |                        |         |              |
-- |   cambiar_estado_lector             |         |                        |                        |         |              |
-- | prestamos_abiertos, lector_en_mora  |         | EXECUTE (vista lectores)|                       |         |              |
-- | prestamos_de                        | EXECUTE |                        |                        |         |              |
-- | crear_cuenta, actualizar_cuenta     |         |                        | EXECUTE (DEFINER)      |         |              |
-- | cuenta_para_login, cambiar_contrasena|        |                        |                        |         | EXECUTE      |
--
-- Decisiones (S25, parte B, punto 1):
--   * prestamo solo se escribe con CALL: registrar_prestamo y registrar_devolucion pasan a SECURITY DEFINER y el
--     bibliotecario NO tiene INSERT ni UPDATE sobre prestamo. Las reglas del Hito 4 (mora, máximo 3, roles) no se saltan.
--   * usuario solo se escribe con funciones SECURITY DEFINER (api.sql): la tabla guarda las cuatro clases de cuenta y
--     con un INSERT directo el bibliotecario podría crear un ADMINISTRADOR.
--   * Nadie borra (no hay DELETE salvo los enlaces libro_autor): la baja de libros y lectores es inactivar.
--   * Los cuatro reportes ya eran vistas (Hito 2): el auditor los lee sin acceso a ninguna tabla.
--   * El lector ve su historial con prestamos_de(documento de la sesión); no puede leer prestamo ni usuario.
--   * Ningún perfil lee la columna password: el login la lee con cuenta_para_login, que solo ejecuta g08_autenticador.
--   * El administrador crea cuentas de BIBLIOTECARIO o AUDITOR, no de LECTOR ni de ADMINISTRADOR (api.sql).
--   * Las cargas CSV del Hito 2 siguen siendo scripts que corre curso; no se exponen en la API (permitido por S26).
--
-- Contraseñas de DESARROLLO (documentadas en el README). La API las lee de variables de entorno con estos valores por
-- defecto. Ningún rol es superusuario ni dueño de las tablas (el dueño sigue siendo curso).

SET search_path TO biblioteca, public;

-- ---------------------------------------------------------------------
-- 0. Borrar los roles si existen (para poder correr el archivo varias veces)
-- ---------------------------------------------------------------------
DO $$
DECLARE
    r text;
BEGIN
    FOREACH r IN ARRAY ARRAY['g08_lector', 'g08_bibliotecario', 'g08_administrador', 'g08_auditor', 'g08_autenticador'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
            EXECUTE format('DROP OWNED BY %I', r);     -- quita sus privilegios en esta base
            EXECUTE format('DROP ROLE %I', r);
        END IF;
    END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 1. Roles con LOGIN (uno por perfil, más el del login) y la segunda puerta: USAGE en el esquema
-- ---------------------------------------------------------------------
CREATE ROLE g08_lector        LOGIN PASSWORD 'lector-g08-2026';
CREATE ROLE g08_bibliotecario LOGIN PASSWORD 'bibliotecario-g08-2026';
CREATE ROLE g08_administrador LOGIN PASSWORD 'administrador-g08-2026';
CREATE ROLE g08_auditor       LOGIN PASSWORD 'auditor-g08-2026';
CREATE ROLE g08_autenticador  LOGIN PASSWORD 'autenticador-g08-2026';

GRANT USAGE ON SCHEMA biblioteca
      TO g08_lector, g08_bibliotecario, g08_administrador, g08_auditor, g08_autenticador;

-- Toda rutina nueva es ejecutable por PUBLIC. Con una SECURITY DEFINER eso sería una puerta abierta: se cierra
-- para todas y se abre una por una abajo.
REVOKE EXECUTE ON ALL ROUTINES IN SCHEMA biblioteca FROM PUBLIC;

-- Los procedimientos del Hito 4 pasan a correr con los permisos de su dueño, con search_path fijo
ALTER PROCEDURE registrar_prestamo(varchar, varchar, varchar)
    SECURITY DEFINER SET search_path = biblioteca, pg_temp;
ALTER PROCEDURE registrar_devolucion(integer, varchar)
    SECURITY DEFINER SET search_path = biblioteca, pg_temp;

-- ---------------------------------------------------------------------
-- 2. LECTOR: consulta el catálogo y su propio historial. Nada más.
-- ---------------------------------------------------------------------
GRANT SELECT  ON catalogo                       TO g08_lector;
GRANT EXECUTE ON FUNCTION prestamos_de(varchar) TO g08_lector;

-- ---------------------------------------------------------------------
-- 3. BIBLIOTECARIO: catálogo (altas, cambios, copias), lectores y préstamos
-- ---------------------------------------------------------------------
-- Libros y copias: escribe directo (no hay reglas del Hito 4 sobre estas tablas; las garantizan los CHECK y las FK)
GRANT SELECT, INSERT, UPDATE ON libro, ejemplar, autor, categoria TO g08_bibliotecario;
GRANT SELECT, INSERT, DELETE ON libro_autor                       TO g08_bibliotecario;   -- cambiar los autores de un libro
GRANT SELECT ON catalogo, ejemplar_situacion                      TO g08_bibliotecario;

-- Préstamos: lee, pero solo escribe con los procedimientos del Hito 4 (única puerta)
GRANT SELECT ON prestamo, prestamos_detalle                       TO g08_bibliotecario;
GRANT EXECUTE ON PROCEDURE registrar_prestamo(varchar, varchar, varchar) TO g08_bibliotecario;
GRANT EXECUTE ON PROCEDURE registrar_devolucion(integer, varchar)        TO g08_bibliotecario;

-- Lectores: los lee con la vista (sin password) y los escribe con funciones que fijan el rol LECTOR
GRANT SELECT ON lectores TO g08_bibliotecario;
GRANT EXECUTE ON FUNCTION prestamos_abiertos(integer), lector_en_mora(integer, date)    TO g08_bibliotecario;
GRANT EXECUTE ON FUNCTION registrar_lector(varchar, varchar, varchar, varchar, varchar, text, varchar),
                          actualizar_lector(varchar, varchar, varchar, varchar, varchar),
                          cambiar_estado_lector(varchar, boolean)                       TO g08_bibliotecario;

-- ---------------------------------------------------------------------
-- 4. ADMINISTRADOR: lista las cuentas SIN la columna password; crea y desactiva cuentas del personal
-- ---------------------------------------------------------------------
GRANT SELECT (id_usuario, documento, nombres, apellidos, correo, telefono, username, id_rol, creado_por, activo)
      ON usuario TO g08_administrador;                                   -- permiso por columna: password no está
GRANT SELECT ON rol TO g08_administrador;
GRANT EXECUTE ON FUNCTION crear_cuenta(varchar, varchar, varchar, varchar, varchar, varchar, text, varchar, varchar),
                          actualizar_cuenta(integer, boolean, text)       TO g08_administrador;

-- ---------------------------------------------------------------------
-- 5. AUDITOR: los cuatro reportes, como vistas. Ninguna tabla.
-- ---------------------------------------------------------------------
GRANT SELECT ON reporte_libros_mas_prestados, reporte_lectores_mas_leen,
                reporte_morosos, reporte_prestamos_en_mora              TO g08_auditor;

-- ---------------------------------------------------------------------
-- 6. AUTENTICADOR: lo usa la API para el login, antes de saber quién es la persona
-- ---------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION cuenta_para_login(varchar), cambiar_contrasena(varchar, text) TO g08_autenticador;

-- ---------------------------------------------------------------------
-- 7. Verificación: qué tiene cada rol (tablas y vistas, columnas, rutinas)
-- ---------------------------------------------------------------------
SELECT rolname, rolsuper, rolcanlogin
FROM   pg_roles WHERE rolname LIKE 'g08\_%' ORDER BY rolname;

SELECT grantee AS rol, table_name AS objeto, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privilegios
FROM   information_schema.role_table_grants
WHERE  table_schema = 'biblioteca' AND grantee LIKE 'g08\_%'
GROUP BY grantee, table_name
ORDER BY grantee, table_name;

SELECT grantee AS rol, table_name AS tabla, privilege_type AS privilegio,
       string_agg(column_name, ', ' ORDER BY column_name) AS columnas
FROM   information_schema.column_privileges
WHERE  table_schema = 'biblioteca' AND grantee = 'g08_administrador'
GROUP BY grantee, table_name, privilege_type;

SELECT grantee AS rol, routine_name AS rutina
FROM   information_schema.role_routine_grants
WHERE  routine_schema = 'biblioteca' AND grantee LIKE 'g08\_%'
ORDER BY grantee, routine_name;
