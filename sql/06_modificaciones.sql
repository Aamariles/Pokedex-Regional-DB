-- ═══════════════════════════════════════════════════════════════════════════
--  POKÉDEX NACIONAL · Script 06 — MODIFICACIONES, ALTER Y ALERTAS DE BORRADO
--  Sección 8 del enunciado: cambiar la base de datos sin dañarla.
--
--    8.1  Tres UPDATE y dos DELETE, siempre con WHERE.
--    8.2  Cuatro ALTER TABLE distintos: agregar una columna, modificar un tipo de dato,
--         agregar una restricción y agregar un índice.
--    8.3  Alertas antes de borrar: la clave foránea que lo impide, la que lo propaga,
--         el trigger que lo registra y el respaldo antes de un DROP TABLE.
--    Además, dos transacciones: una termina en ROLLBACK y la otra en COMMIT.
--
--  Para no tocar los 1.025 Pokémon oficiales, las modificaciones se hacen sobre un
--  Pokémon de prueba que el propio script crea al empezar y borra al terminar. Cada ALTER
--  se deshace después de mostrar su efecto, para que la estructura vuelva a ser la de
--  01_esquema.sql. Así el script se puede repetir cuantas veces se quiera (por ejemplo,
--  en la sustentación) y la base queda igual; solo crece la tabla auditoria, que
--  guarda el registro de lo que se hizo.
--
--  Cómo ejecutarlo en MySQL Workbench:
--    · Pasos 0 a R: el archivo completo con el rayo (Ctrl + Shift + Enter). Cada paso
--      muestra una consulta ANTES del cambio y otra DESPUÉS, cada una en su pestaña.
--    · Pasos L1 y L2 (al final): una sentencia por vez con Ctrl + Enter. Están hechas para
--      fallar: MySQL debe rechazarlas, y el mensaje de error es la evidencia.
--  El instalador lo ejecuta y deja el resultado en la carpeta evidencias/.
--
--  Formato: cada paso empieza con "-- @paso <id>", seguido de su título, su clase y su
--  objetivo. "-- @antes", "-- @durante" y "-- @despues" rotulan las consultas de evidencia;
--  "-- @espera error N" marca una sentencia que MySQL debe rechazar con ese error.
-- ═══════════════════════════════════════════════════════════════════════════
USE pokedex;

-- ───────────────────────────── PREPARACIÓN ─────────────────────────────

-- @paso 0
-- @titulo Preparación: crear el Pokémon de prueba
-- @clase Preparación
-- @objetivo Se crea con el procedimiento sp_crear_pokemon, el mismo que usa la aplicación. El procedimiento abre una transacción, inserta la especie, su pokémon, su forma, su tipo, sus habilidades, sus ataques y su número en la Pokédex de Kanto, y termina con COMMIT. @responsable es el nombre que los triggers anotan en la auditoría.
SET @primer_registro = (SELECT COALESCE(MAX(a.id_auditoria), 0) FROM auditoria a);
CALL sp_crear_pokemon('Bosquimon', NULL, NULL, 'Pokémon Bosque',
                      'Pokémon de prueba del script 06. Vive en los bosques y nunca sale en los juegos.',
                      1, 3, 0, 0, 0.6, 8.5, 45, 49, 49, 65, 65, 45,
                      12, NULL, 65, NULL, 34, '22,33,73,75,76', '2', NULL, NULL, NULL, NULL,
                      'Script 06', @numero);
SET @id_pokemon = (SELECT p.id_pokemon FROM pokemon p WHERE p.numero_nacional = @numero AND p.es_principal = 1);
SET @responsable = 'Script 06';
-- @despues
SELECT v.numero_nacional, v.nombre, v.categoria, v.region, v.genero, v.tipo_1, v.tipo_2, v.total_base
FROM v_pokedex_nacional v
WHERE v.numero_nacional = @numero;


-- ───────────────────────────── 8.1 UPDATE Y DELETE ─────────────────────────────

-- @paso U1
-- @titulo UPDATE 1: corregir la categoría y la descripción de una especie
-- @clase UPDATE
-- @objetivo Corregir los textos de la Pokédex. El WHERE va sobre la clave primaria, así que cambia una sola fila. El trigger trg_especie_despues_actualizar deja en la auditoría qué columnas cambiaron.
-- @antes
SELECT e.numero_nacional, e.nombre, e.categoria, e.descripcion
FROM especie e
WHERE e.numero_nacional = @numero;
UPDATE especie
SET categoria   = 'Pokémon Roble',
    descripcion = 'Pokémon de prueba del script 06. Se esconde entre los robles y sus hojas brillan cuando alguien estudia bases de datos.'
WHERE numero_nacional = @numero;
-- @despues
SELECT e.numero_nacional, e.nombre, e.categoria, e.descripcion
FROM especie e
WHERE e.numero_nacional = @numero;

-- @paso U2
-- @titulo UPDATE 2: subir un 10 % el Ataque y la Velocidad
-- @clase UPDATE
-- @objetivo Ajuste de equilibrio: cada columna se recalcula a partir de su propio valor. Las reglas CHECK siguen vigilando el resultado (una estadística no puede pasar de 255 ni bajar de 1).
-- @antes
SELECT p.id_pokemon, p.ataque_base, p.velocidad_base
FROM pokemon p
WHERE p.id_pokemon = @id_pokemon;
UPDATE pokemon
SET ataque_base    = ROUND(ataque_base * 1.10),
    velocidad_base = ROUND(velocidad_base * 1.10)
WHERE id_pokemon = @id_pokemon;
-- @despues
SELECT p.id_pokemon, p.ataque_base, p.velocidad_base
FROM pokemon p
WHERE p.id_pokemon = @id_pokemon;

-- @paso U3
-- @titulo UPDATE 3: cambiar el tipo primario, con un UPDATE de varias tablas
-- @clase UPDATE
-- @objetivo El tipo está en forma_tipo y el Pokémon se reconoce por su forma principal: el UPDATE une las dos tablas y cambia solo la fila de la posición 1 (tipo primario) de esa forma. Pasa de Planta a Hada.
-- @antes
SELECT f.id_forma, ft.posicion, t.nombre AS tipo
FROM forma f
JOIN forma_tipo ft ON ft.id_forma = f.id_forma
JOIN tipo t        ON t.id_tipo = ft.id_tipo
WHERE f.id_pokemon = @id_pokemon AND f.es_principal = 1;
UPDATE forma_tipo ft
JOIN forma f ON f.id_forma = ft.id_forma
SET ft.id_tipo = (SELECT t.id_tipo FROM tipo t WHERE t.nombre = 'Hada')
WHERE f.id_pokemon = @id_pokemon
  AND f.es_principal = 1
  AND ft.posicion = 1;
-- @despues
SELECT f.id_forma, ft.posicion, t.nombre AS tipo
FROM forma f
JOIN forma_tipo ft ON ft.id_forma = f.id_forma
JOIN tipo t        ON t.id_tipo = ft.id_tipo
WHERE f.id_pokemon = @id_pokemon AND f.es_principal = 1;

-- @paso D1
-- @titulo DELETE 1: quitar un ataque que el Pokémon ya no debe aprender
-- @clase DELETE
-- @objetivo Corregir la lista de ataques. El WHERE usa las dos columnas de la clave primaria de la tabla intermedia, así que borra exactamente una fila: el Pokémon y el ataque siguen existiendo, solo se rompe el vínculo entre ellos.
-- @antes
SELECT pa.id_pokemon, a.id_ataque, a.nombre AS ataque
FROM pokemon_ataque pa
JOIN ataque a ON a.id_ataque = pa.id_ataque
WHERE pa.id_pokemon = @id_pokemon
ORDER BY a.nombre;
DELETE FROM pokemon_ataque
WHERE id_pokemon = @id_pokemon
  AND id_ataque = 73;
-- @despues
SELECT pa.id_pokemon, a.id_ataque, a.nombre AS ataque
FROM pokemon_ataque pa
JOIN ataque a ON a.id_ataque = pa.id_ataque
WHERE pa.id_pokemon = @id_pokemon
ORDER BY a.nombre;


-- ───────────────────────────── TRANSACCIONES ─────────────────────────────

-- @paso T1
-- @titulo Transacción con ROLLBACK: probar un cambio masivo y deshacerlo
-- @clase Transacción
-- @objetivo Antes de aplicar un cambio que toca muchas filas (subir un 10 % la potencia de todos los ataques de tipo Hada), se prueba dentro de una transacción. Mientras no haya COMMIT, el cambio solo existe para esta sesión; ROLLBACK lo deshace como si nunca hubiera ocurrido.
START TRANSACTION;
-- @antes
SELECT COUNT(*) AS ataques_de_tipo_hada, SUM(a.potencia) AS potencia_total
FROM ataque a
WHERE a.id_tipo = (SELECT t.id_tipo FROM tipo t WHERE t.nombre = 'Hada') AND a.potencia IS NOT NULL;
UPDATE ataque
SET potencia = ROUND(potencia * 1.10)
WHERE id_tipo = (SELECT t.id_tipo FROM tipo t WHERE t.nombre = 'Hada')
  AND potencia IS NOT NULL;
-- @durante
SELECT COUNT(*) AS ataques_de_tipo_hada, SUM(a.potencia) AS potencia_total
FROM ataque a
WHERE a.id_tipo = (SELECT t.id_tipo FROM tipo t WHERE t.nombre = 'Hada') AND a.potencia IS NOT NULL;
ROLLBACK;
-- @despues
SELECT COUNT(*) AS ataques_de_tipo_hada, SUM(a.potencia) AS potencia_total
FROM ataque a
WHERE a.id_tipo = (SELECT t.id_tipo FROM tipo t WHERE t.nombre = 'Hada') AND a.potencia IS NOT NULL;

-- @paso T2
-- @titulo Transacción con COMMIT: dos cambios que van juntos
-- @clase Transacción
-- @objetivo Registrar al Pokémon en la Pokédex de Johto y, a la vez, anotar que evoluciona de Bulbasaur. Los dos cambios deben quedar juntos o no quedar: si el segundo fallara, ROLLBACK desharía también el primero. Como los dos salen bien, COMMIT los vuelve permanentes.
START TRANSACTION;
INSERT INTO numero_regional (id_pokedex, numero_nacional, numero_regional)
SELECT pr.id_pokedex, @numero, COALESCE(MAX(nr.numero_regional), 0) + 1
FROM pokedex_regional pr
LEFT JOIN numero_regional nr ON nr.id_pokedex = pr.id_pokedex
WHERE pr.nombre = 'Johto Actualizado'
GROUP BY pr.id_pokedex;
INSERT INTO evolucion (numero_evolucion, numero_preevolucion, id_metodo_evolucion, nivel_minimo)
VALUES (@numero, 1, 1, 20);
COMMIT;
-- @despues
SELECT pr.nombre AS pokedex_regional, nr.numero_regional,
       (SELECT ve.preevolucion FROM v_evolucion ve WHERE ve.numero_evolucion = @numero) AS evoluciona_de,
       (SELECT ve.como_evoluciona FROM v_evolucion ve WHERE ve.numero_evolucion = @numero) AS como
FROM numero_regional nr
JOIN pokedex_regional pr ON pr.id_pokedex = nr.id_pokedex
WHERE nr.numero_nacional = @numero
ORDER BY pr.id_pokedex;

-- @paso D2
-- @titulo DELETE 2: borrar el Pokémon de prueba con todo lo que depende de él
-- @clase DELETE
-- @objetivo Se borra una sola fila de especie y ON DELETE CASCADE se lleva sus filas hijas en las demás tablas. El trigger trg_especie_antes_borrar deja en la auditoría quién lo borró, cuándo y qué se llevó.
-- @antes
SELECT (SELECT COUNT(*) FROM especie WHERE numero_nacional = @numero) AS especie,
       (SELECT COUNT(*) FROM pokemon WHERE numero_nacional = @numero) AS pokemon,
       (SELECT COUNT(*) FROM forma WHERE id_pokemon = @id_pokemon) AS forma,
       (SELECT COUNT(*) FROM forma_tipo WHERE id_forma IN (SELECT id_forma FROM forma WHERE id_pokemon = @id_pokemon)) AS forma_tipo,
       (SELECT COUNT(*) FROM pokemon_habilidad WHERE id_pokemon = @id_pokemon) AS pokemon_habilidad,
       (SELECT COUNT(*) FROM pokemon_ataque WHERE id_pokemon = @id_pokemon) AS pokemon_ataque,
       (SELECT COUNT(*) FROM numero_regional WHERE numero_nacional = @numero) AS numero_regional,
       (SELECT COUNT(*) FROM evolucion WHERE numero_evolucion = @numero) AS evolucion;
DELETE FROM especie
WHERE numero_nacional = @numero;
-- @despues
SELECT (SELECT COUNT(*) FROM especie WHERE numero_nacional = @numero) AS especie,
       (SELECT COUNT(*) FROM pokemon WHERE numero_nacional = @numero) AS pokemon,
       (SELECT COUNT(*) FROM forma WHERE id_pokemon = @id_pokemon) AS forma,
       (SELECT COUNT(*) FROM forma_tipo WHERE id_forma IN (SELECT id_forma FROM forma WHERE id_pokemon = @id_pokemon)) AS forma_tipo,
       (SELECT COUNT(*) FROM pokemon_habilidad WHERE id_pokemon = @id_pokemon) AS pokemon_habilidad,
       (SELECT COUNT(*) FROM pokemon_ataque WHERE id_pokemon = @id_pokemon) AS pokemon_ataque,
       (SELECT COUNT(*) FROM numero_regional WHERE numero_nacional = @numero) AS numero_regional,
       (SELECT COUNT(*) FROM evolucion WHERE numero_evolucion = @numero) AS evolucion;
-- @despues
SELECT a.id_auditoria, a.fecha, a.usuario_bd, a.responsable, a.accion, a.tabla, a.id_registro, a.descripcion
FROM auditoria a
WHERE a.id_auditoria > @primer_registro
  AND a.tabla IN ('especie', 'pokemon') AND a.id_registro = @numero
ORDER BY a.id_auditoria;
SET @responsable = NULL;


-- ───────────────────────────── 8.2 ALTER TABLE ─────────────────────────────

-- @paso A1
-- @titulo ALTER 1: agregar una columna
-- @clase ALTER
-- @objetivo Guardar cuándo se registró cada especie, para distinguir las que se crean desde la aplicación. Al agregar la columna con DEFAULT CURRENT_TIMESTAMP, MySQL llena también las filas que ya existían. Después se quita (ALTER TABLE … DROP COLUMN) para que la tabla vuelva a ser la de 01_esquema.sql.
-- @antes
SELECT c.ORDINAL_POSITION AS posicion, c.COLUMN_NAME AS columna, c.COLUMN_TYPE AS tipo, c.IS_NULLABLE AS nulo, c.COLUMN_DEFAULT AS por_defecto
FROM information_schema.COLUMNS c
WHERE c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME = 'especie'
ORDER BY c.ORDINAL_POSITION;
ALTER TABLE especie
  ADD COLUMN fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  COMMENT 'Cuándo se registró la especie en la base';
-- @despues
SELECT c.ORDINAL_POSITION AS posicion, c.COLUMN_NAME AS columna, c.COLUMN_TYPE AS tipo, c.IS_NULLABLE AS nulo, c.COLUMN_DEFAULT AS por_defecto
FROM information_schema.COLUMNS c
WHERE c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME = 'especie'
ORDER BY c.ORDINAL_POSITION;
-- @despues
SELECT e.numero_nacional, e.nombre, e.fecha_registro
FROM especie e
WHERE e.numero_nacional IN (1, 25, 1025);
ALTER TABLE especie DROP COLUMN fecha_registro;

-- @paso A2
-- @titulo ALTER 2: modificar un tipo de dato
-- @clase ALTER
-- @objetivo Ampliar el nombre de las formas de 60 a 80 caracteres, para nombres largos creados desde la aplicación. MODIFY COLUMN conserva los datos porque todos caben en el tipo nuevo. Después se devuelve a VARCHAR(60): ningún nombre pasa de 38 caracteres.
-- @antes
SELECT c.COLUMN_NAME AS columna, c.COLUMN_TYPE AS tipo, c.IS_NULLABLE AS nulo,
       (SELECT MAX(CHAR_LENGTH(f.nombre)) FROM forma f) AS nombre_mas_largo
FROM information_schema.COLUMNS c
WHERE c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME = 'forma' AND c.COLUMN_NAME = 'nombre';
ALTER TABLE forma
  MODIFY COLUMN nombre VARCHAR(80) NOT NULL COMMENT 'Nombre de la forma: "Mega-Charizard X", "Forma de Alola"…';
-- @despues
SELECT c.COLUMN_NAME AS columna, c.COLUMN_TYPE AS tipo, c.IS_NULLABLE AS nulo,
       (SELECT MAX(CHAR_LENGTH(f.nombre)) FROM forma f) AS nombre_mas_largo
FROM information_schema.COLUMNS c
WHERE c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME = 'forma' AND c.COLUMN_NAME = 'nombre';
ALTER TABLE forma
  MODIFY COLUMN nombre VARCHAR(60) NOT NULL COMMENT 'Nombre de la forma: "Mega-Charizard X", "Forma de Alola"…';

-- @paso A3
-- @titulo ALTER 3: agregar una restricción CHECK
-- @clase ALTER
-- @objetivo Exigir que la categoría de la Pokédex tenga la forma «Pokémon …», como todas las oficiales, para que no se cuelen errores al escribirla en la aplicación. Al agregarla, MySQL revisa las 1.025 filas que ya existen y la rechazaría si alguna no cumpliera; desde ese momento rechaza cualquier categoría que no cumpla, con el error 3819. Después se quita con DROP CHECK.
-- @antes
SELECT CONSTRAINT_NAME AS restriccion, ENFORCED AS activa
FROM information_schema.TABLE_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'especie' AND CONSTRAINT_TYPE = 'CHECK'
ORDER BY CONSTRAINT_NAME;
ALTER TABLE especie
  ADD CONSTRAINT ck_especie_categoria CHECK (categoria LIKE 'Pokémon %');
-- @despues
SELECT CONSTRAINT_NAME AS restriccion, ENFORCED AS activa
FROM information_schema.TABLE_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'especie' AND CONSTRAINT_TYPE = 'CHECK'
ORDER BY CONSTRAINT_NAME;
-- @espera error 3819
UPDATE especie SET categoria = 'Semilla' WHERE numero_nacional = 1;
ALTER TABLE especie DROP CHECK ck_especie_categoria;

-- @paso A4
-- @titulo ALTER 4: agregar un índice
-- @clase ALTER
-- @objetivo La búsqueda por categoría recorre la tabla completa (EXPLAIN muestra type = ALL). Con el índice, MySQL va directo a las filas buscadas (type = ref). Después se quita con DROP INDEX.
-- @antes
EXPLAIN SELECT e.numero_nacional, e.nombre FROM especie e WHERE e.categoria = 'Pokémon Ratón';
ALTER TABLE especie ADD INDEX ix_especie_categoria (categoria);
-- @despues
EXPLAIN SELECT e.numero_nacional, e.nombre FROM especie e WHERE e.categoria = 'Pokémon Ratón';
ALTER TABLE especie DROP INDEX ix_especie_categoria;


-- ───────────────────────────── 8.3 ALERTAS ANTES DE BORRAR ─────────────────────────────

-- @paso R
-- @titulo Respaldo antes de un DROP TABLE
-- @clase Alerta
-- @objetivo Procedimiento antes de borrar una tabla: (1) respaldar sus datos en otra tabla (o con mysqldump), (2) revisar en el catálogo qué tablas dependen de ella por clave foránea, porque MySQL no deja borrar una tabla referenciada, y (3) recién entonces borrar. Aquí se respalda la tabla ataque y se borra la copia, que no tiene dependencias. DROP TABLE no se puede deshacer con ROLLBACK.
CREATE TABLE respaldo_ataque AS SELECT * FROM ataque;
-- @despues
SELECT (SELECT COUNT(*) FROM ataque) AS filas_en_ataque, (SELECT COUNT(*) FROM respaldo_ataque) AS filas_en_el_respaldo;
-- @despues
SELECT k.TABLE_NAME AS tabla_que_depende, k.CONSTRAINT_NAME AS clave_foranea, k.REFERENCED_TABLE_NAME AS tabla_referenciada
FROM information_schema.KEY_COLUMN_USAGE k
WHERE k.REFERENCED_TABLE_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_NAME IN ('ataque', 'respaldo_ataque')
ORDER BY k.REFERENCED_TABLE_NAME, k.TABLE_NAME;
DROP TABLE respaldo_ataque;
-- @despues
SELECT COUNT(*) AS tablas_respaldo_que_quedan
FROM information_schema.TABLES t
WHERE t.TABLE_SCHEMA = DATABASE() AND t.TABLE_NAME = 'respaldo_ataque';

-- @paso L1
-- @titulo Alerta: borrar una región con Pokémon asociados
-- @clase Alerta
-- @objetivo La clave foránea fk_especie_region tiene ON DELETE RESTRICT: MySQL impide borrar Kanto mientras haya especies originarias de allí y responde con el error 1451. Nada se borra. (Ejecutar sola, con Ctrl + Enter.)
-- @espera error 1451
DELETE FROM region WHERE id_region = 1;

-- @paso L2
-- @titulo Alerta: borrar una tabla de la que dependen otras
-- @clase Alerta
-- @objetivo DROP TABLE no se puede deshacer, pero MySQL no deja borrar una tabla que otras referencian con clave foránea: tipo la usan forma_tipo y ataque, y responde con el error 3730. Además, el usuario de la página no tiene permiso DROP. (Ejecutar sola, con Ctrl + Enter.)
-- @espera error 3730
DROP TABLE tipo;
