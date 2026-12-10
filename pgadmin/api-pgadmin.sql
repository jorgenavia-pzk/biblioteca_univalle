-- VERSION PGADMIN (Query Tool): vistas y funciones de la API (Hito 5). Corre DESPUÉS de programacion y reportes; luego roles-pgadmin.sql.
-- api.sql — Hito 5: lo que la base le ofrece a la API (vistas y funciones "puerta")
-- Uso (desde la raíz del repo), DESPUÉS de programacion.sql y reportes.sql:
--   docker compose exec postgres psql -U curso -d curso -f /scripts/api.sql
--   docker compose exec postgres psql -U curso -d curso -f /scripts/roles.sql
-- Se puede correr cuantas veces se quiera (CREATE OR REPLACE). Copia idéntica en postgres/init/04_api.sql.
--
-- Por qué existe este archivo (S24, secciones 3.5 y 3.6):
--   * VISTAS = ventanas. Cada perfil lee la vista que necesita y no la tabla de abajo. Así el lector ve el catálogo sin
--     ver la tabla usuario, y nadie lee la columna password a través de una vista.
--   * FUNCIONES SECURITY DEFINER = la única puerta para escribir en usuario. La tabla mezcla las cuatro clases de cuenta,
--     así que un permiso por columna no basta: con INSERT sobre usuario, un bibliotecario podría crearse una cuenta de
--     ADMINISTRADOR. Las funciones fijan el rol de la cuenta y validan que la contraseña llegue con hash bcrypt.
--   * Todas fijan search_path (sin él, un rol podría "suplantar" una tabla en otro esquema) y en roles.sql se les quita
--     el EXECUTE a PUBLIC: solo las ejecuta el rol que las necesita.
-- El hash de las contraseñas lo calcula la API (bcryptjs, costo 10); a la base solo llega el hash. Es el mismo formato
-- bcrypt que ya usan las cargas del Hito 2 con crypt(..., gen_salt('bf', 10)), así que los dos se verifican igual.

SET search_path TO biblioteca, public;

-- =====================================================================
-- Vistas
-- =====================================================================

-- Catálogo: un libro por fila, con autores y disponibilidad calculada (libro_disponibles, Hito 3).
-- Lo leen el lector (solo los activos, lo filtra la API) y el bibliotecario (todos).
CREATE OR REPLACE VIEW catalogo AS
SELECT d.isbn,
       d.titulo,
       (SELECT string_agg(a.nombre, ', ' ORDER BY a.nombre)
        FROM   libro_autor la JOIN autor a ON a.id_autor = la.id_autor
        WHERE  la.id_libro = l.id_libro)            AS autores,
       d.categoria,
       l.anio_publicacion,
       l.activo,
       d.total_copias::integer                       AS total_copias,
       d.disponibles::integer                        AS disponibles
FROM   libro_disponibles d
JOIN   libro l ON l.id_libro = d.id_libro;

-- Lectores para el mostrador: sin password, con su situación calculada (funciones del Hito 4, escritas una sola vez).
-- Ojo: las funciones de una vista se ejecutan con los permisos de QUIEN CONSULTA, por eso el bibliotecario recibe
-- EXECUTE sobre prestamos_abiertos y lector_en_mora (y SELECT sobre prestamo) en roles.sql.
CREATE OR REPLACE VIEW lectores AS
SELECT u.id_usuario,
       u.documento,
       u.nombres,
       u.apellidos,
       u.correo,
       u.telefono,
       u.activo,
       prestamos_abiertos(u.id_usuario)  AS prestamos_abiertos,
       lector_en_mora(u.id_usuario)      AS en_mora
FROM   usuario u
JOIN   rol r ON r.id_rol = u.id_rol
WHERE  r.nombre = 'LECTOR';

-- Préstamos con nombres en vez de ids. Estado y días de mora con la MISMA definición de lector_en_mora y de los reportes:
-- abierto y fecha_vencimiento < hoy (el que vence hoy todavía no está en mora).
CREATE OR REPLACE VIEW prestamos_detalle AS
SELECT p.id_prestamo,
       lec.documento,
       lec.nombres || ' ' || lec.apellidos              AS lector,
       l.isbn,
       l.titulo,
       p.numero_copia,
       p.fecha_prestamo,
       p.fecha_vencimiento,
       p.fecha_devolucion,
       reg.username                                     AS registrado_por,
       rec.username                                     AS recibido_por,
       CASE WHEN p.fecha_devolucion IS NOT NULL        THEN 'DEVUELTO'
            WHEN p.fecha_vencimiento < CURRENT_DATE    THEN 'EN MORA'
            ELSE 'ABIERTO' END                          AS estado,
       CASE WHEN p.fecha_devolucion IS NULL AND p.fecha_vencimiento < CURRENT_DATE
            THEN CURRENT_DATE - p.fecha_vencimiento
            ELSE 0 END                                  AS dias_mora,
       CASE WHEN p.fecha_devolucion IS NOT NULL
            THEN greatest(p.fecha_devolucion - p.fecha_vencimiento, 0) END  AS dias_retraso
FROM   prestamo p
JOIN   usuario  lec ON lec.id_usuario = p.id_lector
JOIN   libro    l   ON l.id_libro     = p.id_libro
JOIN   usuario  reg ON reg.id_usuario = p.id_registra
LEFT JOIN usuario rec ON rec.id_usuario = p.id_recibe;

-- Cuentas sin la columna password. Es el tipo de fila que devuelven las funciones del administrador.
CREATE OR REPLACE VIEW cuentas AS
SELECT u.id_usuario,
       u.username      AS usuario,
       u.documento,
       u.nombres,
       u.apellidos,
       u.correo,
       u.telefono,
       r.nombre        AS perfil,
       u.activo,
       c.username      AS creado_por
FROM   usuario u
JOIN   rol r          ON r.id_rol = u.id_rol
LEFT JOIN usuario c   ON c.id_usuario = u.creado_por;

-- =====================================================================
-- Login (lo ejecuta solo el rol del login, g08_autenticador)
-- =====================================================================

-- Devuelve el hash y el perfil de una cuenta para que la API compare con bcrypt. Ningún perfil lee la columna password:
-- esta función es la única forma, y solo para una cuenta a la vez.
CREATE OR REPLACE FUNCTION cuenta_para_login(p_usuario varchar)
RETURNS TABLE (id_usuario integer, usuario varchar, documento varchar, nombre text,
               hash text, perfil varchar, activo boolean)
LANGUAGE sql STABLE
SECURITY DEFINER SET search_path = biblioteca, pg_temp
AS $$
    SELECT u.id_usuario, u.username, u.documento, u.nombres || ' ' || u.apellidos,
           u.password, r.nombre, u.activo
    FROM   usuario u
    JOIN   rol r ON r.id_rol = u.id_rol
    WHERE  u.username = p_usuario;
$$;

-- Cambiar la propia contraseña (la API ya verificó la actual con bcrypt). Solo acepta un hash bcrypt.
CREATE OR REPLACE FUNCTION cambiar_contrasena(p_usuario varchar, p_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = biblioteca, pg_temp
AS $$
BEGIN
    IF p_hash IS NULL OR p_hash !~ '^\$2[aby]\$[0-9]{2}\$.{53}$' THEN
        RAISE EXCEPTION 'La contraseña debe llegar con hash bcrypt, nunca en texto plano';
    END IF;
    UPDATE usuario SET password = p_hash WHERE username = p_usuario AND activo;
    RETURN FOUND;
END;
$$;

-- =====================================================================
-- Lector: su propio historial
-- =====================================================================

-- Historial de un lector. La API la llama con el documento DE LA SESIÓN, nunca con uno que venga en la URL:
-- todos los lectores usan el mismo rol de PostgreSQL, así que la base no sabe cuál está conectado (S24, sección 9).
CREATE OR REPLACE FUNCTION prestamos_de(p_documento varchar)
RETURNS TABLE (id_prestamo integer, isbn varchar, titulo varchar, numero_copia smallint,
               fecha_prestamo date, fecha_vencimiento date, fecha_devolucion date,
               estado text, dias_mora integer)
LANGUAGE sql STABLE
SECURITY DEFINER SET search_path = biblioteca, pg_temp
AS $$
    SELECT d.id_prestamo, d.isbn, d.titulo, d.numero_copia,
           d.fecha_prestamo, d.fecha_vencimiento, d.fecha_devolucion,
           d.estado, d.dias_mora
    FROM   prestamos_detalle d
    WHERE  d.documento = p_documento
    ORDER BY d.fecha_prestamo DESC, d.id_prestamo DESC;
$$;

-- =====================================================================
-- Bibliotecario: alta, cambios y baja de lectores
-- =====================================================================

-- Alta de un lector. El rol queda fijo en LECTOR; usuario = documento (misma regla que la carga CSV del Hito 2).
CREATE OR REPLACE FUNCTION registrar_lector(p_documento varchar, p_nombres varchar, p_apellidos varchar,
                                            p_correo varchar, p_telefono varchar, p_hash text,
                                            p_bibliotecario varchar)
RETURNS SETOF lectores
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_id    integer;
    v_quien integer;
BEGIN
    IF p_hash IS NULL OR p_hash !~ '^\$2[aby]\$[0-9]{2}\$.{53}$' THEN
        RAISE EXCEPTION 'La contraseña debe llegar con hash bcrypt, nunca en texto plano';
    END IF;
    SELECT id_usuario INTO v_quien FROM usuario WHERE username = p_bibliotecario;

    INSERT INTO usuario (documento, nombres, apellidos, correo, telefono, username, password, id_rol, creado_por)
    VALUES (btrim(p_documento), btrim(p_nombres), btrim(p_apellidos), lower(btrim(p_correo)),
            nullif(btrim(p_telefono), ''), btrim(p_documento), p_hash,
            (SELECT id_rol FROM rol WHERE nombre = 'LECTOR'), v_quien)
    RETURNING id_usuario INTO v_id;

    RETURN QUERY SELECT * FROM lectores WHERE lectores.id_usuario = v_id;
END;
$$;

-- Cambio de datos de un lector. Solo toca filas con rol LECTOR: si el documento es de otra clase de cuenta,
-- no devuelve nada y la API responde 404.
CREATE OR REPLACE FUNCTION actualizar_lector(p_documento varchar, p_nombres varchar, p_apellidos varchar,
                                             p_correo varchar, p_telefono varchar)
RETURNS SETOF lectores
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_id integer;
BEGIN
    UPDATE usuario
    SET    nombres   = btrim(p_nombres),
           apellidos = btrim(p_apellidos),
           correo    = lower(btrim(p_correo)),
           telefono  = nullif(btrim(p_telefono), '')
    WHERE  documento = p_documento
      AND  id_rol = (SELECT id_rol FROM rol WHERE nombre = 'LECTOR')
    RETURNING id_usuario INTO v_id;

    RETURN QUERY SELECT * FROM lectores WHERE lectores.id_usuario = v_id;
END;
$$;

-- Baja (activo = false) o reactivación de un lector. La baja es inactivar, nunca borrar: el historial se conserva.
-- Regla del grupo: no se da de baja a quien tiene préstamos abiertos (primero devuelve los libros).
CREATE OR REPLACE FUNCTION cambiar_estado_lector(p_documento varchar, p_activo boolean)
RETURNS SETOF lectores
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_id      integer;
    v_nombre  text;
BEGIN
    SELECT u.id_usuario, u.nombres || ' ' || u.apellidos INTO v_id, v_nombre
    FROM   usuario u JOIN rol r ON r.id_rol = u.id_rol
    WHERE  u.documento = p_documento AND r.nombre = 'LECTOR';
    IF NOT FOUND THEN
        RETURN;                                   -- la API responde 404
    END IF;

    IF NOT p_activo AND prestamos_abiertos(v_id) > 0 THEN
        RAISE EXCEPTION 'El lector % tiene % préstamo(s) abierto(s): debe devolverlos antes de darse de baja',
                        v_nombre, prestamos_abiertos(v_id);
    END IF;

    UPDATE usuario SET activo = p_activo WHERE id_usuario = v_id;
    RETURN QUERY SELECT * FROM lectores WHERE lectores.id_usuario = v_id;
END;
$$;

-- =====================================================================
-- Administrador: cuentas del personal
-- =====================================================================

-- Decisión del grupo: el administrador crea cuentas de BIBLIOTECARIO y de AUDITOR. Los lectores los registra el
-- bibliotecario (o la carga CSV) y otro ADMINISTRADOR no se crea desde la API (evita que una cuenta robada se multiplique).
CREATE OR REPLACE FUNCTION crear_cuenta(p_documento varchar, p_nombres varchar, p_apellidos varchar,
                                        p_correo varchar, p_telefono varchar, p_usuario varchar,
                                        p_hash text, p_perfil varchar, p_administrador varchar)
RETURNS SETOF cuentas
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_id     integer;
    v_quien  integer;
    v_perfil text := upper(btrim(p_perfil));
BEGIN
    IF v_perfil IS NULL OR v_perfil NOT IN ('BIBLIOTECARIO', 'AUDITOR') THEN
        RAISE EXCEPTION 'El administrador solo crea cuentas de BIBLIOTECARIO o AUDITOR (perfil recibido: %)', p_perfil;
    END IF;
    IF p_hash IS NULL OR p_hash !~ '^\$2[aby]\$[0-9]{2}\$.{53}$' THEN
        RAISE EXCEPTION 'La contraseña debe llegar con hash bcrypt, nunca en texto plano';
    END IF;
    SELECT id_usuario INTO v_quien FROM usuario WHERE username = p_administrador;

    INSERT INTO usuario (documento, nombres, apellidos, correo, telefono, username, password, id_rol, creado_por)
    VALUES (btrim(p_documento), btrim(p_nombres), btrim(p_apellidos), lower(btrim(p_correo)),
            nullif(btrim(p_telefono), ''), btrim(p_usuario), p_hash,
            (SELECT id_rol FROM rol WHERE nombre = v_perfil), v_quien)
    RETURNING id_usuario INTO v_id;

    RETURN QUERY SELECT * FROM cuentas WHERE cuentas.id_usuario = v_id;
END;
$$;

-- Activar o desactivar una cuenta del personal, o ponerle una contraseña nueva (NULL = no cambia).
-- Solo cuentas de BIBLIOTECARIO o AUDITOR: con otra cuenta no devuelve nada y la API responde 404.
CREATE OR REPLACE FUNCTION actualizar_cuenta(p_id integer, p_activo boolean, p_hash text)
RETURNS SETOF cuentas
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_id integer;
BEGIN
    IF p_hash IS NOT NULL AND p_hash !~ '^\$2[aby]\$[0-9]{2}\$.{53}$' THEN
        RAISE EXCEPTION 'La contraseña debe llegar con hash bcrypt, nunca en texto plano';
    END IF;

    UPDATE usuario
    SET    activo   = coalesce(p_activo, activo),
           password = coalesce(p_hash, password)
    WHERE  id_usuario = p_id
      AND  id_rol IN (SELECT id_rol FROM rol WHERE nombre IN ('BIBLIOTECARIO', 'AUDITOR'))
    RETURNING id_usuario INTO v_id;

    RETURN QUERY SELECT * FROM cuentas WHERE cuentas.id_usuario = v_id;
END;
$$;
