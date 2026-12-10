-- pruebas-permisos.sql — Hito 5: batería de permisos por rol (S25, parte B, punto 3)
-- Requisitos: base cargada (cargas, datos-prueba.sql, reportes.sql) y luego api.sql y roles.sql.
-- Uso:  docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-permisos.sql
-- Cada caso dice qué se espera. Los que escriben corren dentro de BEGIN ... ROLLBACK: la base queda igual.
-- Los "debe fallar" por permisos deben fallar con "permission denied" (no con otro error).
-- Se prueba con SET ROLE desde curso (S24, sección 3.8); la prueba de verdad con conexiones reales es la API.

\set ON_ERROR_STOP off
\set VERBOSITY terse
SET search_path TO biblioteca, public;

-- Un hash bcrypt de prueba, calculado aquí como curso (la API lo calcula con bcryptjs)
SELECT crypt('Clave-de-prueba-1', gen_salt('bf', 10)) AS hash \gset

\echo ''
\echo '==================== g08_lector ===================='
SET ROLE g08_lector;
\echo '-- L1 pasa: el catálogo (32 libros activos)'
SELECT count(*) AS libros_activos FROM catalogo WHERE activo;
\echo '-- L2 pasa: el historial de Valentina (3 préstamos: 1 devuelto, 1 en mora, 1 abierto)'
SELECT titulo, estado, dias_mora FROM prestamos_de('1000000003');
\echo '-- L3 falla: permission denied for table usuario'
SELECT documento, password FROM usuario LIMIT 1;
\echo '-- L4 falla: permission denied for table prestamo'
SELECT count(*) FROM prestamo;
\echo '-- L5 falla: permission denied for view reporte_morosos'
SELECT * FROM reporte_morosos;
\echo '-- L6 falla: permission denied for procedure registrar_prestamo'
CALL registrar_prestamo('1000000006', '9780000000008', 'bibliotecario');
\echo '-- L7 falla: permission denied for function cuenta_para_login (no puede leer hashes)'
SELECT * FROM cuenta_para_login('administrador');
RESET ROLE;

\echo ''
\echo '==================== g08_bibliotecario ===================='
SET ROLE g08_bibliotecario;
\echo '-- B1 pasa: lectores en mora, por la vista (Camila, Valentina, Juan David)'
SELECT documento, nombres, prestamos_abiertos, en_mora FROM lectores WHERE en_mora ORDER BY documento;
\echo '-- B2 pasa: registrar un préstamo con el procedimiento del Hito 4 (Sebastián, El Aleph)'
BEGIN;
CALL registrar_prestamo('1000000006', '9780000000008', 'bibliotecario');
SELECT documento, titulo, estado, registrado_por FROM prestamos_detalle
WHERE  documento = '1000000006' AND fecha_devolucion IS NULL;
ROLLBACK;
\echo '-- B3 falla (TRIGGER del Hito 4 disparado por g08_bibliotecario): Camila está en mora'
CALL registrar_prestamo('1000000005', '9780000000009', 'bibliotecario');
\echo '-- B4 falla (TRIGGER): Juan David ya tiene 3 préstamos abiertos y está en mora'
CALL registrar_prestamo('1000000004', '9780000000009', 'bibliotecario');
\echo '-- B5 pasa: registrar la devolución del préstamo en mora de Camila (sale de la mora)'
BEGIN;
SELECT id_prestamo AS prestamo_camila FROM prestamos_detalle
WHERE  documento = '1000000005' AND fecha_devolucion IS NULL \gset
CALL registrar_devolucion(:prestamo_camila, 'bibliotecario');
SELECT documento, en_mora FROM lectores WHERE documento = '1000000005';
ROLLBACK;
\echo '-- B6 falla: permission denied for table prestamo (no puede saltarse el procedimiento)'
INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento)
VALUES (6, 8, 1, 22, CURRENT_DATE + 14);
\echo '-- B7 falla: permission denied for table libro (la baja es inactivar, no borrar)'
DELETE FROM libro WHERE isbn = '9780000000032';
\echo '-- B8 pasa: inactivar un libro'
BEGIN;
UPDATE libro SET activo = false WHERE isbn = '9780000000032' RETURNING isbn, activo;
ROLLBACK;
\echo '-- B9 falla: permission denied for table usuario (no ve cuentas ni hashes)'
SELECT username, password FROM usuario LIMIT 1;
\echo '-- B10 pasa: registrar un lector (la función fija el rol LECTOR)'
BEGIN;
SELECT documento, nombres, activo, en_mora
FROM   registrar_lector('1000000099', 'Laura', 'Ríos', 'laura.rios@correo-ejemplo.edu.co', '3001000099',
                        :'hash', 'bibliotecario');
ROLLBACK;
\echo '-- B11 falla: la contraseña llega en texto plano (la función exige un hash bcrypt)'
SELECT * FROM registrar_lector('1000000098', 'Pedro', 'Plano', 'pedro.plano@correo-ejemplo.edu.co', NULL,
                               '1000000098', 'bibliotecario');
\echo '-- B12 falla (regla del grupo): dar de baja a Juan David, que tiene préstamos abiertos'
SELECT * FROM cambiar_estado_lector('1000000004', false);
\echo '-- B13 falla: permission denied for view reporte_prestamos_en_mora (los reportes son del auditor)'
SELECT * FROM reporte_prestamos_en_mora;
\echo '-- B14 falla: permission denied for function crear_cuenta (no crea cuentas del personal)'
SELECT * FROM crear_cuenta('3000000099', 'Ana', 'Admin', 'ana.admin@correo-ejemplo.edu.co', NULL, 'ana',
                           :'hash', 'ADMINISTRADOR', 'bibliotecario');
RESET ROLE;

\echo ''
\echo '==================== g08_administrador ===================='
SET ROLE g08_administrador;
\echo '-- A1 pasa: listar las cuentas del personal, sin la columna password'
SELECT u.id_usuario, u.username, r.nombre AS perfil, u.activo
FROM   usuario u JOIN rol r USING (id_rol)
WHERE  r.nombre <> 'LECTOR' ORDER BY u.id_usuario;
\echo '-- A2 falla: permission denied for table usuario (SELECT * pide también password)'
SELECT * FROM usuario LIMIT 1;
\echo '-- A3 falla: permission denied for table usuario (la columna password, sola)'
SELECT password FROM usuario LIMIT 1;
\echo '-- A4 pasa: crear una cuenta de BIBLIOTECARIO (creado_por = administrador)'
BEGIN;
SELECT usuario, perfil, activo, creado_por
FROM   crear_cuenta('3000000010', 'Pedro', 'Pérez', 'pedro.perez@correo-ejemplo.edu.co', '3003000010', 'pedro',
                    :'hash', 'BIBLIOTECARIO', 'administrador');
ROLLBACK;
\echo '-- A5 falla (regla del grupo): el administrador no crea otro ADMINISTRADOR'
SELECT * FROM crear_cuenta('3000000011', 'Otro', 'Admin', 'otro.admin@correo-ejemplo.edu.co', NULL, 'otroadmin',
                           :'hash', 'ADMINISTRADOR', 'administrador');
\echo '-- A6 falla: permission denied for table usuario (no cambia perfiles con un UPDATE directo)'
UPDATE usuario SET id_rol = 3 WHERE username = 'bibliotecario';
\echo '-- A7 pasa: desactivar la cuenta del bibliotecario de prueba (1 fila)'
BEGIN;
SELECT usuario, perfil, activo FROM actualizar_cuenta(22, false, NULL);
ROLLBACK;
\echo '-- A8 pasa sin filas: la cuenta 1 es una lectora, no del personal (la API responde 404)'
SELECT count(*) AS filas FROM actualizar_cuenta(1, false, NULL);
\echo '-- A9 falla: permission denied for table prestamo'
SELECT count(*) FROM prestamo;
RESET ROLE;

\echo ''
\echo '==================== g08_auditor ===================='
SET ROLE g08_auditor;
\echo '-- U1 pasa: los cuatro reportes (21, 2, 3 y 4 filas)'
SELECT (SELECT count(*) FROM reporte_libros_mas_prestados) AS reporte_1,
       (SELECT count(*) FROM reporte_lectores_mas_leen)    AS reporte_2,
       (SELECT count(*) FROM reporte_morosos)              AS reporte_3,
       (SELECT count(*) FROM reporte_prestamos_en_mora)    AS reporte_4;
\echo '-- U2 pasa: avisos de mora (Juan David 26 días, Valentina 16, Juan David 6, Camila 2)'
SELECT lector, titulo, dias_mora FROM reporte_prestamos_en_mora;
\echo '-- U3 falla: permission denied for table prestamo'
SELECT count(*) FROM prestamo;
\echo '-- U4 falla: permission denied for table usuario'
SELECT correo FROM usuario LIMIT 1;
\echo '-- U5 falla: permission denied for view catalogo'
SELECT count(*) FROM catalogo;
\echo '-- U6 falla: permission denied for table libro (no modifica nada)'
UPDATE libro SET titulo = 'HACKEADO';
RESET ROLE;

\echo ''
\echo '==================== g08_autenticador ===================='
SET ROLE g08_autenticador;
\echo '-- T1 pasa: datos de login de una cuenta (el hash empieza por $2a$10$)'
SELECT usuario, perfil, activo, left(hash, 7) AS hash FROM cuenta_para_login('bibliotecario');
\echo '-- T2 pasa sin filas: una cuenta que no existe'
SELECT count(*) AS filas FROM cuenta_para_login('no-existe');
\echo '-- T3 falla: permission denied for table usuario (solo una cuenta a la vez, por la función)'
SELECT username, password FROM usuario;
\echo '-- T4 falla: permission denied for view catalogo'
SELECT count(*) FROM catalogo;
\echo '-- T5 falla: permission denied for function prestamos_de'
SELECT * FROM prestamos_de('1000000003');
RESET ROLE;

\echo ''
\echo '==================== PUBLIC (cualquier rol nuevo) ===================='
\echo '-- P1: ningún rol g08 es superusuario ni dueño de tablas (0 filas)'
SELECT c.relname, pg_get_userbyid(c.relowner) AS dueno
FROM   pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE  n.nspname = 'biblioteca' AND pg_get_userbyid(c.relowner) LIKE 'g08\_%';
\echo '-- P2: rutinas SECURITY DEFINER del esquema y quién las puede ejecutar (PUBLIC no aparece)'
SELECT p.proname AS rutina, p.prosecdef AS security_definer,
       coalesce(array_to_string(p.proacl, ' '), '(por defecto: PUBLIC)') AS permisos
FROM   pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE  n.nspname = 'biblioteca' AND p.prosecdef
ORDER BY p.proname;
