-- evidencia.sql — Hito 4: evidencia de funcionamiento con los datos del proyecto (esquema biblioteca)
-- Pensado para grabar el video o tomar los pantallazos: cada paso es "consulta antes -> operación -> consulta después".
-- Requisitos: esquema, cargas, datos-prueba.sql y programacion.sql ya ejecutados.
-- Uso con psql:    docker compose exec postgres psql -U curso -d curso -f /scripts/../entregas/H4/evidencia.sql
--                  (o desde la raíz del repo:  docker compose exec -T postgres psql -U curso -d curso < entregas/H4/evidencia.sql)
-- Uso en pgAdmin:  abrir el archivo en el Query Tool y ejecutar de a un paso (seleccionar el bloque y F5).
-- AL TERMINAR corre de nuevo datos-prueba.sql: deja los préstamos como estaban (28, 19 abiertos).
-- Los pasos marcados "debe fallar" muestran el ERROR a propósito: es la evidencia de que el trigger rechaza.

SET search_path TO biblioteca, public;

SELECT '1. ANTES: Pedro Páramo (2 copias) y los préstamos de Mariana' AS paso;
SELECT isbn, titulo, total_copias, disponibles FROM libro_disponibles WHERE isbn = '9780000000005';
SELECT prestamos_abiertos(1) AS abiertos_mariana, lector_en_mora(1) AS en_mora;

SELECT '2. PROCEDIMIENTO: el bibliotecario presta Pedro Páramo a Mariana' AS paso;
CALL registrar_prestamo('1000000001', '9780000000005', 'bibliotecario');

SELECT '3. DESPUÉS: una copia menos disponible y un préstamo abierto más' AS paso;
SELECT isbn, titulo, total_copias, disponibles FROM libro_disponibles WHERE isbn = '9780000000005';
SELECT prestamos_abiertos(1) AS abiertos_mariana;
SELECT id_prestamo, numero_copia, fecha_prestamo, fecha_vencimiento, fecha_devolucion
FROM   prestamo WHERE id_lector = 1 AND fecha_devolucion IS NULL;

SELECT '4. EL TRIGGER RECHAZA (debe fallar): Valentina está en mora, por el procedimiento' AS paso;
SELECT documento, nombres, apellidos FROM reporte_morosos ORDER BY apellidos;
CALL registrar_prestamo('1000000003', '9780000000003', 'bibliotecario');

SELECT '5. EL TRIGGER RECHAZA (debe fallar): un INSERT directo para Camila (en mora) se salta el procedimiento pero no el trigger' AS paso;
INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento)
VALUES (5, 3, 2, (SELECT id_usuario FROM usuario WHERE username = 'bibliotecario'), CURRENT_DATE + 14);

SELECT '6. EL TRIGGER RECHAZA (debe fallar): quien registra no es BIBLIOTECARIO' AS paso;
INSERT INTO prestamo (id_lector, id_libro, numero_copia, id_registra, fecha_vencimiento)
VALUES (1, 3, 2, (SELECT id_usuario FROM usuario WHERE username = 'administrador'), CURRENT_DATE + 14);

SELECT '7. MÁXIMO DE 3: Mariana ya tiene 1; con 2 más llega a 3 y el cuarto se rechaza (debe fallar)' AS paso;
CALL registrar_prestamo('1000000001', '9780000000003', 'bibliotecario');
CALL registrar_prestamo('1000000001', '9780000000007', 'bibliotecario');
SELECT prestamos_abiertos(1) AS abiertos_mariana;
CALL registrar_prestamo('1000000001', '9780000000012', 'bibliotecario');

SELECT '8. DEVOLUCIÓN: Valentina devuelve su préstamo vencido y sale de la mora' AS paso;
SELECT lector_en_mora(3) AS en_mora_antes, prestamos_abiertos(3) AS abiertos_antes;
DO $$
DECLARE v_id integer;
BEGIN
    SELECT id_prestamo INTO v_id FROM prestamo
    WHERE id_lector = 3 AND fecha_devolucion IS NULL AND fecha_vencimiento < CURRENT_DATE
    ORDER BY fecha_vencimiento LIMIT 1;
    CALL registrar_devolucion(v_id, 'bibliotecario');
END $$;
SELECT lector_en_mora(3) AS en_mora_despues, prestamos_abiertos(3) AS abiertos_despues;
SELECT documento, nombres, apellidos FROM reporte_morosos ORDER BY apellidos;   -- Valentina ya no aparece

SELECT '9. Y ahora SÍ puede pedir otro libro' AS paso;
CALL registrar_prestamo('1000000003', '9780000000013', 'bibliotecario');

SELECT '10. Al terminar: correr datos-prueba.sql para dejar los datos como estaban' AS paso;
