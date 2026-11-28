-- ═══════════════════════════════════════════════════════════════════════════
--  POKÉDEX NACIONAL · Script 05 — PRUEBAS DE INTEGRIDAD
--  Cada prueba intenta romper una regla de la base. La prueba pasa cuando MySQL
--  RECHAZA la sentencia con el error esperado: así se demuestra que las reglas de
--  sql/01_esquema.sql no son adorno, sino que el servidor las hace cumplir.
--
--  El instalador las ejecuta todas (el resultado queda en instalacion.log).
--  Para demostrarlas a mano en MySQL Workbench:
--    · Pruebas que esperan un error: ejecuta una sola sentencia con Ctrl + Enter y lee
--      el error en el panel inferior. No cambian nada, porque MySQL no las deja pasar.
--    · Pruebas 27, 28, 41 y 42: sí modifican datos. Selecciona el bloque completo, desde
--      START TRANSACTION hasta ROLLBACK, y ejecútalo con Ctrl + Shift + Enter:
--      verás la consulta de control antes y después, y el ROLLBACK final lo deshace todo.
--
--  Errores de MySQL que aparecen:
--    1062  valor repetido en una clave primaria o única
--    1048  valor nulo en una columna NOT NULL
--    1452  clave foránea: la fila padre no existe
--    1451  clave foránea: la fila tiene hijas (ON DELETE RESTRICT)
--    3819  no se cumple una restricción CHECK
--    1264  número fuera del rango del tipo de dato
--    1406  texto más largo que la columna
--    1644  un trigger o un procedimiento rechazó el cambio con SIGNAL
--
--  Cada prueba empieza con "-- @prueba <número>".
-- ═══════════════════════════════════════════════════════════════════════════
USE pokedex;

-- ───────────────────────────── CLAVE PRIMARIA ─────────────────────────────

-- @prueba 01
-- @mecanismo PRIMARY KEY
-- @regla Dos tipos no pueden tener el mismo identificador (el 10 ya es Fuego)
-- @espera error 1062
INSERT INTO tipo (id_tipo, nombre) VALUES (10, 'Tipo repetido');

-- @prueba 02
-- @mecanismo PRIMARY KEY compuesta
-- @regla Un pokémon no puede tener dos veces el mismo ataque (Charizard ya aprende Lanzallamas)
-- @espera error 1062
INSERT INTO pokemon_ataque (id_pokemon, id_ataque) VALUES (6, 53);

-- ───────────────────────────── CLAVES ÚNICAS ─────────────────────────────

-- @prueba 03
-- @mecanismo UNIQUE
-- @regla El nombre de un tipo no se repite, ni cambiando mayúsculas o tildes (ya existe Eléctrico)
-- @espera error 1062
INSERT INTO tipo (id_tipo, nombre) VALUES (99, 'ELECTRICO');

-- @prueba 04
-- @mecanismo UNIQUE
-- @regla Dos especies no pueden compartir nombre japonés (Raichu con el de Pikachu)
-- @espera error 1062
UPDATE especie SET nombre_japones = 'ピカチュウ' WHERE numero_nacional = 26;

-- @prueba 05
-- @mecanismo UNIQUE compuesta
-- @regla En una Pokédex regional cada número es de una sola especie (el 1 de Kanto es Bulbasaur)
-- @espera error 1062
INSERT INTO numero_regional (id_pokedex, numero_nacional, numero_regional) VALUES (2, 152, 1);

-- @prueba 06
-- @mecanismo UNIQUE compuesta
-- @regla Una forma no puede tener dos veces el mismo tipo (Charmander ya es de tipo Fuego)
-- @espera error 1062
INSERT INTO forma_tipo (id_forma, posicion, id_tipo) VALUES (4, 2, 10);

-- @prueba 07
-- @mecanismo UNIQUE con expresión
-- @regla Una especie tiene un solo pokémon principal (Mega-Charizard X no puede serlo también)
-- @espera error 1062
UPDATE pokemon SET es_principal = 1 WHERE id_pokemon = 10034;

-- @prueba 08
-- @mecanismo UNIQUE con expresión
-- @regla Un pokémon tiene una sola forma principal (no pueden serlo las 28 letras de Unown)
-- @espera error 1062
UPDATE forma SET es_principal = 1 WHERE id_pokemon = 201;

-- ───────────────────────────── NOT NULL ─────────────────────────────

-- @prueba 09
-- @mecanismo NOT NULL
-- @regla Un tipo no puede quedar sin nombre
-- @espera error 1048
INSERT INTO tipo (id_tipo, nombre) VALUES (99, NULL);

-- ───────────────────────────── CLAVES FORÁNEAS ─────────────────────────────

-- @prueba 10
-- @mecanismo FOREIGN KEY
-- @regla Un pokémon no puede aprender un ataque que no existe en el catálogo
-- @espera error 1452
INSERT INTO pokemon_ataque (id_pokemon, id_ataque) VALUES (6, 60000);

-- @prueba 11
-- @mecanismo FOREIGN KEY
-- @regla Una especie no puede ser originaria de una región que no existe
-- @espera error 1452
UPDATE especie SET id_region = 99 WHERE numero_nacional = 6;

-- @prueba 12
-- @mecanismo ON DELETE RESTRICT
-- @regla No se puede borrar un tipo mientras haya formas o ataques que lo usan
-- @espera error 1451
DELETE FROM tipo WHERE id_tipo = 10;

-- @prueba 13
-- @mecanismo ON DELETE RESTRICT
-- @regla No se puede borrar una región que tiene especies y Pokédex regionales
-- @espera error 1451
DELETE FROM region WHERE id_region = 1;

-- ───────────────────────────── RESTRICCIONES CHECK ─────────────────────────────

-- @prueba 14
-- @mecanismo CHECK
-- @regla La potencia de un ataque es positiva o no existe (NULL), nunca 0
-- @espera error 3819
UPDATE ataque SET potencia = 0 WHERE id_ataque = 53;

-- @prueba 15
-- @mecanismo CHECK
-- @regla La precisión de un ataque va de 1 a 100
-- @espera error 3819
UPDATE ataque SET precision_pct = 150 WHERE id_ataque = 53;

-- @prueba 16
-- @mecanismo CHECK
-- @regla Un ataque se puede usar al menos una vez (PP mayor que 0)
-- @espera error 3819
UPDATE ataque SET pp = 0 WHERE id_ataque = 53;

-- @prueba 17
-- @mecanismo CHECK
-- @regla Las estadísticas base son positivas
-- @espera error 3819
UPDATE pokemon SET velocidad_base = 0 WHERE id_pokemon = 6;

-- @prueba 18
-- @mecanismo CHECK
-- @regla La altura es positiva
-- @espera error 3819
UPDATE pokemon SET altura_m = 0 WHERE id_pokemon = 6;

-- @prueba 19
-- @mecanismo CHECK
-- @regla Una forma tiene como máximo dos tipos (no existe la posición 3)
-- @espera error 3819
INSERT INTO forma_tipo (id_forma, posicion, id_tipo) VALUES (4, 3, 3);

-- @prueba 20
-- @mecanismo CHECK
-- @regla Un valor booleano solo puede ser 0 o 1
-- @espera error 3819
UPDATE especie SET es_legendario = 2 WHERE numero_nacional = 6;

-- @prueba 21
-- @mecanismo CHECK entre dos columnas
-- @regla Una especie no puede ser legendaria y mítica a la vez (Mewtwo ya es legendario)
-- @espera error 3819
UPDATE especie SET es_mitico = 1 WHERE numero_nacional = 150;

-- @prueba 22
-- @mecanismo CHECK
-- @regla Un nombre no puede quedar en blanco, aunque no sea nulo
-- @espera error 3819
UPDATE tipo SET nombre = '   ' WHERE id_tipo = 10;

-- @prueba 23
-- @mecanismo CHECK
-- @regla El número nacional empieza en 1
-- @espera error 3819
INSERT INTO especie (numero_nacional, nombre, nombre_japones, nombre_romaji, categoria, descripcion, id_region)
VALUES (0, 'Especie de prueba', 'テスト', 'Tesuto', 'Pokémon de prueba', 'Fila de prueba.', 1);

-- @prueba 24
-- @mecanismo CHECK
-- @regla La ruta de una imagen está dentro de media/imagenes y es un archivo PNG
-- @espera error 3819
UPDATE imagen SET ruta = 'C:/fotos/charizard.jpg' WHERE id_forma = 6 AND es_variocolor = 0;

-- ───────────────────────────── TIPOS DE DATO ─────────────────────────────

-- @prueba 25
-- @mecanismo Tipo de dato
-- @regla Una estadística no pasa de 255 (TINYINT UNSIGNED)
-- @espera error 1264
UPDATE pokemon SET ps_base = 300 WHERE id_pokemon = 6;

-- @prueba 26
-- @mecanismo Tipo de dato
-- @regla El nombre de un tipo no pasa de 20 caracteres (VARCHAR(20))
-- @espera error 1406
UPDATE tipo SET nombre = 'Un nombre de tipo demasiado largo' WHERE id_tipo = 10;

-- ───────────────────────────── ACCIONES EN CASCADA ─────────────────────────────
--  Estas dos pruebas no esperan un error: la sentencia se acepta y se comprueba su efecto.
--  La misma consulta se ejecuta antes y después del cambio: cuenta las filas hijas, y
--  después del cambio tiene que dar 0. El ROLLBACK final deja todo como estaba.

-- @prueba 27
-- @mecanismo ON DELETE CASCADE
-- @regla Al borrar un pokémon se borran con él sus formas, tipos, imágenes, voces y ataques
-- @espera resultado 0
START TRANSACTION;
SELECT (SELECT COUNT(*) FROM forma          WHERE id_pokemon = 10034)
     + (SELECT COUNT(*) FROM forma_tipo     WHERE id_forma   = 10134)
     + (SELECT COUNT(*) FROM imagen         WHERE id_forma   = 10134)
     + (SELECT COUNT(*) FROM voz            WHERE id_pokemon = 10034)
     + (SELECT COUNT(*) FROM pokemon_ataque WHERE id_pokemon = 10034) AS filas_de_mega_charizard_x;
DELETE FROM pokemon WHERE id_pokemon = 10034;
SELECT (SELECT COUNT(*) FROM forma          WHERE id_pokemon = 10034)
     + (SELECT COUNT(*) FROM forma_tipo     WHERE id_forma   = 10134)
     + (SELECT COUNT(*) FROM imagen         WHERE id_forma   = 10134)
     + (SELECT COUNT(*) FROM voz            WHERE id_pokemon = 10034)
     + (SELECT COUNT(*) FROM pokemon_ataque WHERE id_pokemon = 10034) AS filas_de_mega_charizard_x;
ROLLBACK;

-- @prueba 28
-- @mecanismo ON UPDATE CASCADE
-- @regla Al cambiar el identificador de un tipo, cambia en todas las formas y ataques que lo usan
-- @espera resultado 0
START TRANSACTION;
SELECT (SELECT COUNT(*) FROM forma_tipo WHERE id_tipo = 10)
     + (SELECT COUNT(*) FROM ataque     WHERE id_tipo = 10) AS filas_con_el_identificador_10;
UPDATE tipo SET id_tipo = 99 WHERE id_tipo = 10;
SELECT (SELECT COUNT(*) FROM forma_tipo WHERE id_tipo = 10)
     + (SELECT COUNT(*) FROM ataque     WHERE id_tipo = 10) AS filas_con_el_identificador_10;
ROLLBACK;

-- ───────────────────────────── HABILIDADES Y GÉNERO ─────────────────────────────

-- @prueba 29
-- @mecanismo UNIQUE
-- @regla Dos habilidades no pueden llamarse igual, ni cambiando mayúsculas (ya existe Espesura)
-- @espera error 1062
INSERT INTO habilidad (id_habilidad, nombre, id_generacion) VALUES (999, 'ESPESURA', 3);

-- @prueba 30
-- @mecanismo PRIMARY KEY compuesta
-- @regla Un pokémon no puede tener dos veces la misma habilidad (Bulbasaur ya tiene Espesura)
-- @espera error 1062
INSERT INTO pokemon_habilidad (id_pokemon, id_habilidad, es_oculta) VALUES (1, 65, 0);

-- @prueba 31
-- @mecanismo UNIQUE con expresión
-- @regla Un pokémon tiene como mucho una habilidad oculta (Bulbasaur ya tiene Clorofila)
-- @espera error 1062
UPDATE pokemon_habilidad SET es_oculta = 1 WHERE id_pokemon = 1 AND id_habilidad = 65;

-- @prueba 32
-- @mecanismo FOREIGN KEY
-- @regla El género es un catálogo: no se puede asignar uno que no existe
-- @espera error 1452
UPDATE especie SET id_genero = 9 WHERE numero_nacional = 6;

-- @prueba 33
-- @mecanismo ON DELETE RESTRICT
-- @regla No se puede borrar un género mientras haya especies que lo usan
-- @espera error 1451
DELETE FROM genero WHERE id_genero = 3;

-- @prueba 34
-- @mecanismo ON DELETE RESTRICT
-- @regla No se puede borrar una habilidad que algún pokémon tiene (Espesura)
-- @espera error 1451
DELETE FROM habilidad WHERE id_habilidad = 65;

-- ───────────────────────────── EVOLUCIONES ─────────────────────────────

-- @prueba 35
-- @mecanismo CHECK
-- @regla El nivel mínimo para evolucionar va de 1 a 100
-- @espera error 3819
UPDATE evolucion SET nivel_minimo = 0 WHERE numero_evolucion = 2;

-- @prueba 36
-- @mecanismo ON DELETE RESTRICT
-- @regla No se puede borrar un objeto que se usa para evolucionar (Piedra Hoja)
-- @espera error 1451
DELETE FROM objeto WHERE id_objeto = 85;

-- @prueba 37
-- @mecanismo TRIGGER de alerta
-- @regla Una especie no puede evolucionar de sí misma (Ivysaur de Ivysaur)
-- @espera error 1644
UPDATE evolucion SET numero_preevolucion = 2 WHERE numero_evolucion = 2;

-- @prueba 38
-- @mecanismo TRIGGER de alerta
-- @regla Las evoluciones no pueden formar un ciclo (Ivysaur evolucionando de Venusaur)
-- @espera error 1644
UPDATE evolucion SET numero_preevolucion = 3 WHERE numero_evolucion = 2;

-- ───────────────────────────── AUDITORÍA Y PROCEDIMIENTOS ─────────────────────────────

-- @prueba 39
-- @mecanismo CHECK
-- @regla La auditoría solo admite las acciones INSERT, UPDATE y DELETE
-- @espera error 3819
INSERT INTO auditoria (accion, tabla, id_registro, descripcion) VALUES ('BORRAR', 'tipo', '1', 'Acción no válida');

-- @prueba 40
-- @mecanismo PROCEDIMIENTO con validación
-- @regla sp_crear_pokemon rechaza un Pokémon con el mismo tipo dos veces, antes de escribir nada
-- @espera error 1644
CALL sp_crear_pokemon('Prueba', NULL, NULL, 'Pokémon Prueba', 'Fila de prueba.', 1, 3, 0, 0, 1.0, 10.0,
                      50, 50, 50, 50, 50, 50, 10, 10, 66, NULL, NULL, '52', '', NULL, NULL, NULL, NULL, 'Prueba', @numero);

-- @prueba 41
-- @mecanismo DEFAULT
-- @regla Si no se indican, la fecha y el usuario de un registro de auditoría se llenan solos
-- @espera resultado 1
START TRANSACTION;
SELECT COUNT(*) AS registros_con_fecha_y_usuario
FROM auditoria
WHERE descripcion = 'Prueba de los valores DEFAULT' AND fecha IS NOT NULL AND usuario_bd <> '';
INSERT INTO auditoria (accion, tabla, id_registro, descripcion) VALUES ('INSERT', 'prueba', '0', 'Prueba de los valores DEFAULT');
SELECT COUNT(*) AS registros_con_fecha_y_usuario
FROM auditoria
WHERE descripcion = 'Prueba de los valores DEFAULT' AND fecha IS NOT NULL AND usuario_bd <> '';
ROLLBACK;

-- @prueba 42
-- @mecanismo TRIGGER de auditoría
-- @regla Al borrar una especie, el trigger deja quién, cuándo y qué se borró (Ditto)
-- @espera resultado 1
START TRANSACTION;
SELECT COUNT(*) AS registros_del_borrado
FROM auditoria
WHERE accion = 'DELETE' AND tabla = 'especie' AND id_registro = '132' AND id_auditoria > @ultimo_registro;
SET @ultimo_registro = (SELECT COALESCE(MAX(id_auditoria), 0) FROM auditoria);
DELETE FROM especie WHERE numero_nacional = 132;
SELECT COUNT(*) AS registros_del_borrado
FROM auditoria
WHERE accion = 'DELETE' AND tabla = 'especie' AND id_registro = '132' AND id_auditoria > @ultimo_registro;
ROLLBACK;
