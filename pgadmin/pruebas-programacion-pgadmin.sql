-- VERSION PGADMIN (Query Tool): batería de pruebas del Hito 4. Corre DESPUÉS de programacion-pgadmin.sql. La tabla de resultados sale al final (pestaña Data Output).
-- pruebas-programacion.sql — Hito 4: batería de pruebas de programacion.sql
-- Uso (desde la raíz del repo; requiere esquema + cargas + datos-prueba.sql + programacion.sql):
--   docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-programacion.sql
-- Para cada regla hay al menos un caso que debe pasar y uno que debe fallar, con el resultado esperado.
-- Cada prueba corre en una subtransacción que se DESHACE al terminar: no deja datos y se puede repetir.
-- Al final: tabla de resultados (✓ = dio lo esperado).
--
-- Datos de datos-prueba.sql que se usan:
--   Valentina (1000000003) y Camila (1000000005): en mora.   Juan David (1000000004): 3 abiertos y en mora.
--   Mariana (1000000001) y Santiago (1000000002): sin préstamos abiertos.   bibliotecario / administrador: cuentas de prueba.
--   ISBN 9780000000003, ...05, ...07: libros de 2 copias con 1 disponible.  ISBN 9780000000023: libro de 1 sola copia.

SET search_path TO biblioteca, public;

DROP TABLE IF EXISTS pg_temp.prueba_resultado;
CREATE TEMP TABLE prueba_resultado (n serial PRIMARY KEY, prueba text NOT NULL, ok boolean NOT NULL, detalle text);

-- Ejecuta p_sql (una sentencia o un bloque DO) y la DESHACE siempre.
--   p_debe_fallar = true: debe lanzar un error cuyo mensaje contenga p_texto; false: debe pasar.
CREATE FUNCTION pg_temp.probar(p_prueba text, p_sql text, p_debe_fallar boolean, p_texto text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    v_fallo boolean := false;
    v_msg   text;
BEGIN
    BEGIN
        EXECUTE p_sql;
        RAISE EXCEPTION '__deshacer__';
    EXCEPTION WHEN OTHERS THEN
        v_fallo := true;
        v_msg   := SQLERRM;
    END;
    IF v_msg = '__deshacer__' THEN
        v_fallo := false;
        v_msg   := NULL;
    END IF;

    IF p_debe_fallar AND NOT v_fallo THEN
        INSERT INTO pg_temp.prueba_resultado (prueba, ok, detalle) VALUES (p_prueba, false, 'debía fallar y pasó');
    ELSIF p_debe_fallar AND p_texto IS NOT NULL AND position(p_texto IN v_msg) = 0 THEN
        INSERT INTO pg_temp.prueba_resultado (prueba, ok, detalle) VALUES (p_prueba, false, 'falló con otro mensaje: ' || v_msg);
    ELSIF p_debe_fallar THEN
        INSERT INTO pg_temp.prueba_resultado (prueba, ok, detalle) VALUES (p_prueba, true, 'falló como se esperaba: ' || v_msg);
    ELSIF v_fallo THEN
        INSERT INTO pg_temp.prueba_resultado (prueba, ok, detalle) VALUES (p_prueba, false, 'debía pasar y falló: ' || v_msg);
    ELSE
        INSERT INTO pg_temp.prueba_resultado (prueba, ok, detalle) VALUES (p_prueba, true, 'pasó como se esperaba');
    END IF;
END;
$$;

CREATE FUNCTION pg_temp.verificar(p_prueba text, p_obtenido text, p_esperado text)
RETURNS void LANGUAGE sql AS $$
    INSERT INTO pg_temp.prueba_resultado (prueba, ok, detalle)
    VALUES (p_prueba, p_obtenido IS NOT DISTINCT FROM p_esperado,
            'obtenido=' || coalesce(p_obtenido, 'NULL') || ' esperado=' || coalesce(p_esperado, 'NULL'));
$$;


-- Un CALL no admite subconsultas como argumento: estas funciones buscan los ids que usan las pruebas de devolución.
CREATE FUNCTION pg_temp.id_abierto(p_lector integer) RETURNS integer LANGUAGE sql AS $$
    SELECT id_prestamo FROM biblioteca.prestamo
    WHERE id_lector = p_lector AND fecha_devolucion IS NULL ORDER BY fecha_vencimiento LIMIT 1 $$;
CREATE FUNCTION pg_temp.id_devuelto() RETURNS integer LANGUAGE sql AS $$
    SELECT id_prestamo FROM biblioteca.prestamo WHERE fecha_devolucion IS NOT NULL ORDER BY id_prestamo LIMIT 1 $$;
CREATE FUNCTION pg_temp.id_cualquier_abierto() RETURNS integer LANGUAGE sql AS $$
    SELECT id_prestamo FROM biblioteca.prestamo WHERE fecha_devolucion IS NULL ORDER BY id_prestamo LIMIT 1 $$;

-- =====================================================================
-- Funciones de apoyo
-- =====================================================================
SELECT pg_temp.verificar('lector_en_mora: Valentina (1 vencido)',   lector_en_mora(3)::text, 'true');
SELECT pg_temp.verificar('lector_en_mora: Juan David (2 vencidos)', lector_en_mora(4)::text, 'true');
SELECT pg_temp.verificar('lector_en_mora: Mariana (sin préstamos)', lector_en_mora(1)::text, 'false');
SELECT pg_temp.verificar('lector_en_mora: devuelto tarde NO es mora (Santiago)', lector_en_mora(2)::text, 'false');
SELECT pg_temp.verificar('lector_en_mora: el que vence hoy NO es mora (a la fecha de vencimiento)',
                         lector_en_mora(4, (SELECT fecha_vencimiento FROM prestamo WHERE id_lector = 4 ORDER BY fecha_vencimiento LIMIT 1))::text, 'false');
SELECT pg_temp.verificar('prestamos_abiertos: Juan David = 3', prestamos_abiertos(4)::text, '3');
SELECT pg_temp.verificar('prestamos_abiertos: Sebastián = 0',  prestamos_abiertos(6)::text, '0');

-- =====================================================================
-- Procedimiento registrar_prestamo (los mensajes salen del procedimiento o del trigger)
-- =====================================================================
-- Debe pasar
SELECT pg_temp.probar('registrar_prestamo: caso feliz (Mariana, Pedro Páramo)',
    $t$CALL registrar_prestamo('1000000001', '9780000000005', 'bibliotecario')$t$, false);
-- Debe fallar: casos de uso
SELECT pg_temp.probar('registrar_prestamo: documento inexistente',
    $t$CALL registrar_prestamo('1999999999', '9780000000005', 'bibliotecario')$t$, true, 'No existe un lector');
SELECT pg_temp.probar('registrar_prestamo: ISBN inexistente',
    $t$CALL registrar_prestamo('1000000001', '9789999999999', 'bibliotecario')$t$, true, 'No existe un libro');
SELECT pg_temp.probar('registrar_prestamo: usuario que registra inexistente',
    $t$CALL registrar_prestamo('1000000001', '9780000000005', 'nadie')$t$, true, 'No existe el usuario');
SELECT pg_temp.probar('registrar_prestamo: sin copias disponibles (libro de 1 copia ya prestado)',
    $t$DO $x$ BEGIN
           CALL registrar_prestamo('1000000001', '9780000000023', 'bibliotecario');
           CALL registrar_prestamo('1000000002', '9780000000023', 'bibliotecario');
       END $x$$t$, true, 'No hay copias disponibles');
SELECT pg_temp.probar('registrar_prestamo: libro inactivo',
    $t$DO $x$ BEGIN
           UPDATE libro SET activo = false WHERE isbn = '9780000000005';
           CALL registrar_prestamo('1000000001', '9780000000005', 'bibliotecario');
       END $x$$t$, true, 'inactivo');
-- Debe fallar: reglas del trigger (el procedimiento no las repite)
SELECT pg_temp.probar('registrar_prestamo: lector en mora (Valentina)',
    $t$CALL registrar_prestamo('1000000003', '9780000000005', 'bibliotecario')$t$, true, 'en mora');
SELECT pg_temp.probar('registrar_prestamo: lector en mora (Camila, 2 días)',
    $t$CALL registrar_prestamo('1000000005', '9780000000003', 'bibliotecario')$t$, true, 'en mora');
SELECT pg_temp.probar('registrar_prestamo: máximo 3 abiertos (3 pasan, el 4.º no)',
    $t$DO $x$ BEGIN
           CALL registrar_prestamo('1000000001', '9780000000003', 'bibliotecario');
           CALL registrar_prestamo('1000000001', '9780000000005', 'bibliotecario');
           CALL registrar_prestamo('1000000001', '9780000000007', 'bibliotecario');
           CALL registrar_prestamo('1000000001', '9780000000012', 'bibliotecario');
       END $x$$t$, true, 'máximo permitido');
SELECT pg_temp.probar('registrar_prestamo: exactamente 3 abiertos sí se permite',
    $t$DO $x$ BEGIN
           CALL registrar_prestamo('1000000001', '9780000000003', 'bibliotecario');
           CALL registrar_prestamo('1000000001', '9780000000005', 'bibliotecario');
           CALL registrar_prestamo('1000000001', '9780000000007', 'bibliotecario');
       END $x$$t$, false);
SELECT pg_temp.probar('registrar_prestamo: copia dañada no se presta (único ejemplar)',
    $t$DO $x$ BEGIN
           UPDATE ejemplar SET condicion = 'DANADO' WHERE id_libro = (SELECT id_libro FROM libro WHERE isbn = '9780000000023');
           CALL registrar_prestamo('1000000001', '9780000000023', 'bibliotecario');
       END $x$$t$, true, 'No hay copias disponibles');

-- =====================================================================
-- Trigger prestamo_validar: rechaza INSERT y UPDATE directos (sin pasar por el procedimiento)
-- =====================================================================
SELECT pg_temp.probar('trigger: INSERT directo a lector en mora (Camila)',
    $t$INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento)
       VALUES (5, 3, 2, 22, CURRENT_DATE + 14)$t$, true, 'en mora');
SELECT pg_temp.probar('trigger: INSERT directo, lector limpio (Mariana) pasa',
    $t$INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento)
       VALUES (1, 3, 2, 22, CURRENT_DATE + 14)$t$, false);
SELECT pg_temp.probar('trigger: id_lector con rol BIBLIOTECARIO',
    $t$INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento)
       VALUES (22, 3, 2, 22, CURRENT_DATE + 14)$t$, true, 'no es un lector');
SELECT pg_temp.probar('trigger: id_registra con rol LECTOR',
    $t$INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento)
       VALUES (1, 3, 2, 2, CURRENT_DATE + 14)$t$, true, 'debe ser BIBLIOTECARIO');
SELECT pg_temp.probar('trigger: id_registra con rol ADMINISTRADOR',
    $t$INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento)
       VALUES (1, 3, 2, 21, CURRENT_DATE + 14)$t$, true, 'debe ser BIBLIOTECARIO');
SELECT pg_temp.probar('trigger: copia PERDIDA',
    $t$DO $x$ BEGIN
           UPDATE ejemplar SET condicion = 'PERDIDO' WHERE id_libro = 3 AND numero_copia = 2;
           INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento)
           VALUES (1, 3, 2, 22, CURRENT_DATE + 14);
       END $x$$t$, true, 'PERDIDO');
SELECT pg_temp.probar('trigger: la misma copia no se presta dos veces (índice único parcial)',
    $t$DO $x$ BEGIN
           INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento) VALUES (1, 3, 2, 22, CURRENT_DATE + 14);
           INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento) VALUES (2, 3, 2, 22, CURRENT_DATE + 14);
       END $x$$t$, true, 'prestamo_copia_abierta_uk');

-- =====================================================================
-- Procedimiento registrar_devolucion
-- =====================================================================
-- (el préstamo más viejo de Valentina es el vencido; Juan David y Valentina tienen préstamos abiertos)
SELECT pg_temp.probar('registrar_devolucion: caso feliz (préstamo en mora de Valentina)',
    $t$CALL registrar_devolucion(pg_temp.id_abierto(3), 'bibliotecario')$t$, false);
SELECT pg_temp.probar('registrar_devolucion: un lector en mora SÍ puede devolver (el trigger no lo bloquea)',
    $t$CALL registrar_devolucion(pg_temp.id_abierto(4), 'bibliotecario')$t$, false);
SELECT pg_temp.probar('registrar_devolucion: al devolver el vencido, Valentina puede pedir otro libro',
    $t$DO $x$ BEGIN
           CALL registrar_devolucion(pg_temp.id_abierto(3), 'bibliotecario');
           CALL registrar_prestamo('1000000003', '9780000000005', 'bibliotecario');
       END $x$$t$, false);
SELECT pg_temp.probar('registrar_devolucion: préstamo ya devuelto',
    $t$CALL registrar_devolucion(pg_temp.id_devuelto(), 'bibliotecario')$t$,
    true, 'ya fue devuelto');
SELECT pg_temp.probar('registrar_devolucion: préstamo inexistente',
    $t$CALL registrar_devolucion(999999, 'bibliotecario')$t$, true, 'No existe el préstamo');
SELECT pg_temp.probar('registrar_devolucion: recibe un ADMINISTRADOR',
    $t$CALL registrar_devolucion(pg_temp.id_cualquier_abierto(), 'administrador')$t$,
    true, 'debe ser BIBLIOTECARIO');

-- =====================================================================
-- Consulta antes / operación / consulta después (la evidencia: el efecto se ve en la vista que calcula la disponibilidad)
-- =====================================================================
DO $$
DECLARE
    v_antes integer; v_prestado integer; v_devuelto integer; v_id integer;
BEGIN
    BEGIN
        SELECT disponibles INTO v_antes FROM libro_disponibles WHERE isbn = '9780000000005';
        CALL registrar_prestamo('1000000001', '9780000000005', 'bibliotecario');
        SELECT disponibles INTO v_prestado FROM libro_disponibles WHERE isbn = '9780000000005';
        SELECT max(id_prestamo) INTO v_id FROM prestamo WHERE id_lector = 1 AND fecha_devolucion IS NULL;
        CALL registrar_devolucion(v_id, 'bibliotecario');
        SELECT disponibles INTO v_devuelto FROM libro_disponibles WHERE isbn = '9780000000005';
        RAISE EXCEPTION '__deshacer__';
    EXCEPTION WHEN OTHERS THEN
        IF SQLERRM <> '__deshacer__' THEN RAISE; END IF;
    END;
    PERFORM pg_temp.verificar('antes/después: disponibles de Pedro Páramo antes del préstamo', v_antes::text,    '1');
    PERFORM pg_temp.verificar('antes/después: disponibles después de prestar',                v_prestado::text, '0');
    PERFORM pg_temp.verificar('antes/después: disponibles después de devolver',               v_devuelto::text, '1');
END $$;

-- Las pruebas no dejaron nada: los conteos son los de datos-prueba.sql (28 préstamos, 19 abiertos)
SELECT pg_temp.verificar('las pruebas no dejaron préstamos', (SELECT count(*) FROM prestamo)::text, '28');
SELECT pg_temp.verificar('las pruebas no dejaron préstamos abiertos', (SELECT count(*) FROM prestamo WHERE fecha_devolucion IS NULL)::text, '19');

-- =====================================================================
-- RESUMEN
-- =====================================================================
SELECT count(*) FILTER (WHERE ok) AS correctas, count(*) FILTER (WHERE NOT ok) AS fallidas, count(*) AS total
FROM   pg_temp.prueba_resultado;

-- (la tabla detallada va al final: pgAdmin solo muestra el último resultado)
SELECT n, CASE WHEN ok THEN '✓' ELSE '✗' END AS resultado, prueba, detalle
FROM   pg_temp.prueba_resultado ORDER BY n;
