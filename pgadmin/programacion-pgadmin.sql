-- VERSION PGADMIN (Query Tool): procedimientos, funciones y trigger del Hito 4. Corre DESPUÉS de 00-todo y datos-prueba.
-- programacion.sql — Hito 4: lógica en la base de datos del proyecto (esquema biblioteca)
-- Uso (desde la raíz del repo):
--   docker compose exec postgres psql -U curso -d curso -f /scripts/programacion.sql
-- Se puede correr cuantas veces se quiera (CREATE OR REPLACE y DROP TRIGGER IF EXISTS).
-- Una copia idéntica vive en postgres/init/02_programacion.sql para que una base vacía quede creada con todo.
--
-- Reglas del documento del proyecto (sección 3.2, valores por defecto) que implementa:
--   * plazo del préstamo: 14 días
--   * máximo 3 préstamos abiertos por lector
--   * un lector en mora (préstamo abierto con fecha_vencimiento < hoy) no puede pedir otro préstamo
--   * id_lector tiene rol LECTOR; id_registra e id_recibe tienen rol BIBLIOTECARIO
--   * solo se presta una copia en buen estado (condicion = 'BUENO') que no esté ya prestada
-- Son las reglas que el Hito 3 dejó "pendientes para el Hito 4" (entregas/S20/NORMALIZACION.md, sección 5):
-- el esquema no las garantiza solo, porque dependen de OTRAS filas u otras tablas y un CHECK no las ve.
--
-- Dónde va cada regla (S21, secciones 5.4 y 6.2):
--   * TRIGGER  = lo que debe cumplirse SIEMPRE, entre en la puerta que entre (procedimiento, API de M7, un INSERT a mano)
--   * PROCEDIMIENTO = el caso de uso completo (buscar la copia, calcular fechas, mensajes claros y un solo CALL para la API)
-- No hay ningún dato desnormalizado que mantener (NORMALIZACION.md, sección 5), así que no hay trigger AFTER de mantenimiento.

SET search_path TO biblioteca, public;

-- ---------------------------------------------------------------------
-- Funciones de apoyo: las constantes y definiciones del negocio, escritas UNA sola vez
-- ---------------------------------------------------------------------

-- Plazo de un préstamo, en días (regla 3.2). Si cambia, se cambia aquí.
CREATE OR REPLACE FUNCTION plazo_prestamo() RETURNS integer
LANGUAGE sql IMMUTABLE
AS $$ SELECT 14 $$;

-- Máximo de préstamos abiertos por lector (regla 3.2).
CREATE OR REPLACE FUNCTION max_prestamos_abiertos() RETURNS integer
LANGUAGE sql IMMUTABLE
AS $$ SELECT 3 $$;

-- Cuántos préstamos sin devolver tiene un lector.
CREATE OR REPLACE FUNCTION prestamos_abiertos(p_lector integer) RETURNS integer
LANGUAGE sql STABLE
AS $$
    SELECT count(*)::integer
    FROM   prestamo
    WHERE  id_lector = p_lector
      AND  fecha_devolucion IS NULL;
$$;

-- Definición de mora del grupo: tiene algún préstamo SIN devolver con fecha_vencimiento < p_hoy (estricto: el que vence hoy
-- todavía no es mora). Es la misma definición de la vista reporte_morosos.
CREATE OR REPLACE FUNCTION lector_en_mora(p_lector integer, p_hoy date DEFAULT CURRENT_DATE) RETURNS boolean
LANGUAGE sql STABLE
AS $$
    SELECT EXISTS (SELECT 1
                   FROM   prestamo
                   WHERE  id_lector = p_lector
                     AND  fecha_devolucion IS NULL
                     AND  fecha_vencimiento < p_hoy);
$$;

-- ---------------------------------------------------------------------
-- TRIGGER BEFORE: impide saltarse las reglas con un INSERT o UPDATE directo sobre prestamo
-- ---------------------------------------------------------------------
-- Regla: lector con rol LECTOR y activo; registra un BIBLIOTECARIO; copia en buen estado; si el préstamo queda abierto,
-- el lector no está en mora y no pasa de 3 abiertos. En la devolución, quien recibe debe ser BIBLIOTECARIO.
-- Los préstamos que se insertan ya devueltos (historial) no cuentan para mora ni para el máximo: no quedan abiertos.
-- Un UPDATE de devolución NO vuelve a validar mora ni máximo: un lector en mora tiene que poder devolver sus libros.
CREATE OR REPLACE FUNCTION validar_prestamo() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_rol      text;
    v_activo   boolean;
    v_nombre   text;
    v_condicion condicion_ejemplar;
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- el lector
        SELECT r.nombre, u.activo, u.nombres || ' ' || u.apellidos INTO v_rol, v_activo, v_nombre
        FROM   usuario u JOIN rol r ON r.id_rol = u.id_rol
        WHERE  u.id_usuario = NEW.id_lector;
        IF v_rol <> 'LECTOR' THEN
            RAISE EXCEPTION 'El usuario % no es un lector (rol %): solo un LECTOR puede tener préstamos', NEW.id_lector, v_rol;
        END IF;
        IF NOT v_activo THEN
            RAISE EXCEPTION 'El lector % está inactivo y no puede pedir préstamos', v_nombre;
        END IF;

        -- quien registra
        SELECT r.nombre INTO v_rol
        FROM   usuario u JOIN rol r ON r.id_rol = u.id_rol
        WHERE  u.id_usuario = NEW.id_registra;
        IF v_rol <> 'BIBLIOTECARIO' THEN
            RAISE EXCEPTION 'El usuario % (rol %) no puede registrar préstamos: debe ser BIBLIOTECARIO', NEW.id_registra, v_rol;
        END IF;

        -- la copia
        SELECT condicion INTO v_condicion
        FROM   ejemplar
        WHERE  id_libro = NEW.id_libro AND numero_copia = NEW.numero_copia;
        IF v_condicion <> 'BUENO' THEN
            RAISE EXCEPTION 'La copia % del libro % tiene condición % y no se puede prestar', NEW.numero_copia, NEW.id_libro, v_condicion;
        END IF;

        -- reglas del lector, solo si el préstamo queda abierto
        IF NEW.fecha_devolucion IS NULL THEN
            IF lector_en_mora(NEW.id_lector, NEW.fecha_prestamo) THEN
                RAISE EXCEPTION 'El lector % está en mora: debe devolver sus préstamos vencidos antes de pedir otro', v_nombre;
            END IF;
            IF prestamos_abiertos(NEW.id_lector) >= max_prestamos_abiertos() THEN
                RAISE EXCEPTION 'El lector % ya tiene % préstamos abiertos (máximo permitido)', v_nombre, max_prestamos_abiertos();
            END IF;
        END IF;

    ELSE  -- UPDATE OF id_recibe: quien recibe la devolución
        IF NEW.id_recibe IS NOT NULL AND NEW.id_recibe IS DISTINCT FROM OLD.id_recibe THEN
            SELECT r.nombre INTO v_rol
            FROM   usuario u JOIN rol r ON r.id_rol = u.id_rol
            WHERE  u.id_usuario = NEW.id_recibe;
            IF v_rol <> 'BIBLIOTECARIO' THEN
                RAISE EXCEPTION 'El usuario % (rol %) no puede recibir devoluciones: debe ser BIBLIOTECARIO', NEW.id_recibe, v_rol;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prestamo_validar ON prestamo;
CREATE TRIGGER prestamo_validar
    BEFORE INSERT OR UPDATE OF id_recibe ON prestamo
    FOR EACH ROW
    EXECUTE FUNCTION validar_prestamo();

-- ---------------------------------------------------------------------
-- PROCEDIMIENTO: registrar un préstamo (caso de uso completo)
-- ---------------------------------------------------------------------
-- Caso de uso 3.1: el bibliotecario presta un libro a un lector. Recibe el documento del lector y el ISBN del libro (lo que
-- tiene a la mano en el mostrador), elige la primera copia disponible y fija el vencimiento a plazo_prestamo() días.
-- Las reglas de fondo (mora, máximo de 3, roles, copia en buen estado) las impone el trigger prestamo_validar; aquí se
-- comprueba lo propio del caso de uso, con mensajes que dicen qué falló.
CREATE OR REPLACE PROCEDURE registrar_prestamo(p_documento varchar, p_isbn varchar, p_bibliotecario varchar)
LANGUAGE plpgsql
AS $$
DECLARE
    v_lector   integer;
    v_biblio   integer;
    v_libro    integer;
    v_titulo   text;
    v_activo   boolean;
    v_copia    smallint;
    v_id       integer;
    v_vence    date;
BEGIN
    SELECT id_usuario INTO v_lector FROM usuario WHERE documento = p_documento;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe un lector con documento %', p_documento;
    END IF;

    SELECT id_usuario INTO v_biblio FROM usuario WHERE username = p_bibliotecario;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe el usuario % que registra el préstamo', p_bibliotecario;
    END IF;

    SELECT id_libro, titulo, activo INTO v_libro, v_titulo, v_activo FROM libro WHERE isbn = p_isbn;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe un libro con ISBN %', p_isbn;
    END IF;
    IF NOT v_activo THEN
        RAISE EXCEPTION 'El libro "%" está inactivo y no se presta', v_titulo;
    END IF;

    SELECT numero_copia INTO v_copia
    FROM   ejemplar_situacion
    WHERE  id_libro = v_libro AND situacion = 'DISPONIBLE'
    ORDER BY numero_copia
    LIMIT 1;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No hay copias disponibles de "%"', v_titulo;
    END IF;

    v_vence := CURRENT_DATE + plazo_prestamo();
    INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_prestamo, fecha_vencimiento)
    VALUES (v_lector, v_libro, v_copia, v_biblio, CURRENT_DATE, v_vence)      -- aquí actúa prestamo_validar
    RETURNING id_prestamo INTO v_id;

    RAISE NOTICE 'Préstamo % registrado: copia % de "%", vence el %', v_id, v_copia, v_titulo, v_vence;
END;
$$;

-- ---------------------------------------------------------------------
-- PROCEDIMIENTO: registrar una devolución (con sus efectos)
-- ---------------------------------------------------------------------
-- Cierra el préstamo (fecha_devolucion = hoy, id_recibe = quien recibe). Al devolverse, la copia vuelve a figurar
-- DISPONIBLE y el lector sale de la mora si era su único préstamo vencido: ambas cosas se calculan (vistas y funciones),
-- no hay nada más que actualizar. Avisa si se devolvió con retraso.
CREATE OR REPLACE PROCEDURE registrar_devolucion(p_id_prestamo integer, p_bibliotecario varchar)
LANGUAGE plpgsql
AS $$
DECLARE
    v_prestamo prestamo%ROWTYPE;
    v_biblio   integer;
    v_retraso  integer;
BEGIN
    SELECT * INTO v_prestamo FROM prestamo WHERE id_prestamo = p_id_prestamo;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe el préstamo %', p_id_prestamo;
    END IF;
    IF v_prestamo.fecha_devolucion IS NOT NULL THEN
        RAISE EXCEPTION 'El préstamo % ya fue devuelto el %', p_id_prestamo, v_prestamo.fecha_devolucion;
    END IF;

    SELECT id_usuario INTO v_biblio FROM usuario WHERE username = p_bibliotecario;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe el usuario % que recibe la devolución', p_bibliotecario;
    END IF;

    UPDATE prestamo
    SET    fecha_devolucion = CURRENT_DATE,
           id_recibe        = v_biblio                 -- aquí actúa prestamo_validar (rol BIBLIOTECARIO)
    WHERE  id_prestamo = p_id_prestamo;

    v_retraso := greatest(CURRENT_DATE - v_prestamo.fecha_vencimiento, 0);
    IF v_retraso > 0 THEN
        RAISE NOTICE 'Préstamo % devuelto con % día(s) de retraso', p_id_prestamo, v_retraso;
    ELSE
        RAISE NOTICE 'Préstamo % devuelto a tiempo', p_id_prestamo;
    END IF;
END;
$$;
