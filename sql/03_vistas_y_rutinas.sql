-- ═══════════════════════════════════════════════════════════════════════════
--  POKÉDEX NACIONAL · Script 03 — VISTAS, FUNCIONES, PROCEDIMIENTOS Y TRIGGERS
--  Se ejecuta después de cargar los datos (02_datos.sql): así los triggers de
--  auditoría no registran como "nuevas" las 1.025 especies de la carga inicial.
--
--  VISTAS (consultas con nombre; no guardan datos)
--    v_forma                  una fila por forma, ya armada con sus tipos e imágenes
--    v_pokedex_nacional       la Pokédex Nacional: una fila por especie, con su género
--    v_especie_region         en qué regiones aparece cada especie (relación N:M)
--    v_evolucion              cada evolución con los nombres y el método, en texto
--    v_control_de_integridad  las reglas del modelo que SQL no puede declarar
--
--  FUNCIONES
--    fn_cantidad_ataques(id_pokemon)   cuántos ataques puede aprender un pokémon
--    fn_etapa_evolutiva(numero)        1 = no evoluciona de nadie, 2 = primera evolución…
--
--  PROCEDIMIENTOS (los usa la aplicación para crear, editar y eliminar)
--    sp_crear_pokemon     crea una especie con su pokémon, forma, tipos, habilidades,
--                         ataques, Pokédex regionales y evolución, en una sola transacción
--    sp_editar_pokemon    cambia todo lo anterior, en una sola transacción
--    sp_eliminar_pokemon  borra una especie y todo lo que depende de ella
--  Los tres abren una transacción: si todo sale bien terminan con COMMIT; si cualquier
--  sentencia falla, el manejador de errores hace ROLLBACK y no queda nada a medias.
--
--  TRIGGERS
--    Auditoría (guardan en la tabla auditoria quién, cuándo y qué):
--      trg_especie_despues_insertar, trg_especie_despues_actualizar, trg_especie_antes_borrar,
--      trg_pokemon_despues_actualizar, trg_pokemon_antes_borrar, trg_ataque_antes_borrar
--    Alerta (rechazan el cambio con un mensaje claro):
--      trg_evolucion_antes_insertar, trg_evolucion_antes_actualizar
--
--  SQL SECURITY INVOKER: cada vista se ejecuta con los permisos de quien la consulta.
--  Los procedimientos y triggers usan los permisos de quien los creó (DEFINER): por eso el
--  usuario de la página, que solo puede leer las tablas, puede crear y borrar Pokémon
--  únicamente a través de estos procedimientos, que validan y dejan registro.
--
--  Para ejecutarlo en MySQL Workbench: abre el archivo completo y ejecútalo con el rayo
--  (Ctrl + Shift + Enter). Las órdenes DELIMITER le indican a Workbench dónde termina
--  cada procedimiento, porque su cuerpo lleva punto y coma por dentro.
-- ═══════════════════════════════════════════════════════════════════════════

USE pokedex;


-- ═════════════════════════════ VISTAS ═════════════════════════════

-- Una fila por FORMA con todo su contexto: pokémon, especie, categoría, tipos e imágenes.
CREATE OR REPLACE SQL SECURITY INVOKER VIEW v_forma AS
SELECT
  f.id_forma,
  f.nombre                 AS nombre_forma,
  f.es_principal           AS es_forma_principal,
  cf.id_categoria_forma,
  cf.nombre                AS categoria_forma,
  p.id_pokemon,
  p.es_principal           AS es_pokemon_principal,
  p.altura_m,
  p.peso_kg,
  p.ps_base,
  p.ataque_base,
  p.defensa_base,
  p.ataque_especial_base,
  p.defensa_especial_base,
  p.velocidad_base,
  p.ps_base + p.ataque_base + p.defensa_base + p.ataque_especial_base
    + p.defensa_especial_base + p.velocidad_base AS total_base,
  e.numero_nacional,
  e.nombre                 AS nombre_especie,
  t1.id_tipo               AS id_tipo_1,
  t1.nombre                AS tipo_1,
  t2.id_tipo               AS id_tipo_2,
  t2.nombre                AS tipo_2,
  img.ruta                 AS imagen,
  imgv.ruta                AS imagen_variocolor
FROM forma f
JOIN categoria_forma cf ON cf.id_categoria_forma = f.id_categoria_forma
JOIN pokemon p          ON p.id_pokemon = f.id_pokemon
JOIN especie e          ON e.numero_nacional = p.numero_nacional
JOIN forma_tipo ft1     ON ft1.id_forma = f.id_forma AND ft1.posicion = 1
JOIN tipo t1            ON t1.id_tipo = ft1.id_tipo
LEFT JOIN forma_tipo ft2 ON ft2.id_forma = f.id_forma AND ft2.posicion = 2
LEFT JOIN tipo t2        ON t2.id_tipo = ft2.id_tipo
LEFT JOIN imagen img     ON img.id_forma = f.id_forma AND img.es_variocolor = 0
LEFT JOIN imagen imgv    ON imgv.id_forma = f.id_forma AND imgv.es_variocolor = 1;

-- Una fila por ESPECIE (la Pokédex Nacional): sus datos, su región, generación y género,
-- y los tipos, medidas, estadísticas e imágenes de su forma principal.
-- Devuelve exactamente una fila por especie porque la base garantiza un solo pokémon
-- principal por especie y una sola forma principal por pokémon.
CREATE OR REPLACE SQL SECURITY INVOKER VIEW v_pokedex_nacional AS
SELECT
  e.numero_nacional,
  e.nombre,
  e.nombre_japones,
  e.nombre_romaji,
  e.categoria,
  e.descripcion,
  e.es_legendario,
  e.es_mitico,
  r.id_region,
  r.nombre                 AS region,
  g.id_generacion,
  g.nombre                 AS generacion,
  gn.id_genero,
  gn.nombre                AS genero,
  vf.id_pokemon,
  vf.id_forma,
  vf.altura_m,
  vf.peso_kg,
  vf.ps_base,
  vf.ataque_base,
  vf.defensa_base,
  vf.ataque_especial_base,
  vf.defensa_especial_base,
  vf.velocidad_base,
  vf.total_base,
  vf.id_tipo_1,
  vf.tipo_1,
  vf.id_tipo_2,
  vf.tipo_2,
  vf.imagen,
  vf.imagen_variocolor
FROM especie e
JOIN region r     ON r.id_region = e.id_region
JOIN generacion g ON g.id_generacion = r.id_generacion
JOIN genero gn    ON gn.id_genero = e.id_genero
JOIN v_forma vf   ON vf.numero_nacional = e.numero_nacional
                 AND vf.es_pokemon_principal = 1
                 AND vf.es_forma_principal = 1;

-- En qué regiones APARECE cada especie: la relación N:M entre Pokémon y región.
-- Se deduce de numero_regional (cada Pokédex regional pertenece a una región), así que no
-- hace falta guardarla aparte: guardarla dos veces permitiría que las dos copias no coincidan.
CREATE OR REPLACE SQL SECURITY INVOKER VIEW v_especie_region AS
SELECT
  nr.numero_nacional,
  r.id_region,
  r.nombre                    AS region,
  COUNT(*)                    AS pokedex_regionales,
  MIN(nr.numero_regional)     AS primer_numero_regional
FROM numero_regional nr
JOIN pokedex_regional pr ON pr.id_pokedex = nr.id_pokedex
JOIN region r            ON r.id_region = pr.id_region
GROUP BY nr.numero_nacional, r.id_region, r.nombre;

-- Cada evolución con los nombres de las dos especies y el método escrito en texto.
CREATE OR REPLACE SQL SECURITY INVOKER VIEW v_evolucion AS
SELECT
  ev.numero_preevolucion,
  pre.nombre                AS preevolucion,
  ev.numero_evolucion,
  evo.nombre                AS evolucion,
  ev.id_metodo_evolucion,
  me.nombre                 AS metodo,
  ev.nivel_minimo,
  ev.id_objeto,
  o.nombre                  AS objeto,
  CONCAT_WS(' · ', me.nombre, CONCAT('nivel ', ev.nivel_minimo), o.nombre) AS como_evoluciona
FROM evolucion ev
JOIN especie pre         ON pre.numero_nacional = ev.numero_preevolucion
JOIN especie evo         ON evo.numero_nacional = ev.numero_evolucion
JOIN metodo_evolucion me ON me.id_metodo_evolucion = ev.id_metodo_evolucion
LEFT JOIN objeto o       ON o.id_objeto = ev.id_objeto;

-- CONTROL DE INTEGRIDAD. Hay reglas que una tabla no puede declarar porque dependen de
-- que existan filas en otra tabla ("toda forma tiene al menos un tipo"). Esta vista las
-- comprueba: una fila por regla con la cantidad de filas que la incumplen. Todas deben dar 0.
--   SELECT * FROM v_control_de_integridad;
CREATE OR REPLACE SQL SECURITY INVOKER VIEW v_control_de_integridad AS
SELECT 1 AS id_regla,
       'Cada especie tiene exactamente un pokémon principal' AS regla,
       (SELECT COUNT(*)
        FROM especie e
        WHERE (SELECT COUNT(*) FROM pokemon p
               WHERE p.numero_nacional = e.numero_nacional AND p.es_principal = 1) <> 1) AS incumplimientos
UNION ALL
SELECT 2,
       'Cada pokémon tiene exactamente una forma principal',
       (SELECT COUNT(*)
        FROM pokemon p
        WHERE (SELECT COUNT(*) FROM forma f
               WHERE f.id_pokemon = p.id_pokemon AND f.es_principal = 1) <> 1)
UNION ALL
SELECT 3,
       'Toda forma tiene tipo primario',
       (SELECT COUNT(*)
        FROM forma f
        WHERE NOT EXISTS (SELECT 1 FROM forma_tipo ft
                          WHERE ft.id_forma = f.id_forma AND ft.posicion = 1))
UNION ALL
SELECT 4,
       'Todo pokémon puede aprender al menos un ataque',
       (SELECT COUNT(*)
        FROM pokemon p
        WHERE NOT EXISTS (SELECT 1 FROM pokemon_ataque pa WHERE pa.id_pokemon = p.id_pokemon))
UNION ALL
SELECT 5,
       'Todo pokémon tiene una o dos habilidades normales',
       (SELECT COUNT(*)
        FROM pokemon p
        WHERE (SELECT COUNT(*) FROM pokemon_habilidad ph
               WHERE ph.id_pokemon = p.id_pokemon AND ph.es_oculta = 0) NOT BETWEEN 1 AND 2)
UNION ALL
SELECT 6,
       'Ninguna forma tiene imagen variocolor sin su imagen normal',
       (SELECT COUNT(*)
        FROM imagen i
        WHERE i.es_variocolor = 1
          AND NOT EXISTS (SELECT 1 FROM imagen n WHERE n.id_forma = i.id_forma AND n.es_variocolor = 0))
UNION ALL
SELECT 7,
       'Ningún pokémon tiene voz clásica sin su voz actual',
       (SELECT COUNT(*)
        FROM voz v
        WHERE v.es_clasica = 1
          AND NOT EXISTS (SELECT 1 FROM voz a WHERE a.id_pokemon = v.id_pokemon AND a.es_clasica = 0))
UNION ALL
SELECT 8,
       'La categoría "Forma base" coincide con la forma principal del pokémon principal',
       (SELECT COUNT(*)
        FROM forma f
        JOIN pokemon p          ON p.id_pokemon = f.id_pokemon
        JOIN categoria_forma cf ON cf.id_categoria_forma = f.id_categoria_forma
        WHERE (cf.nombre = 'Forma base' AND NOT (f.es_principal = 1 AND p.es_principal = 1))
           OR (cf.nombre <> 'Forma base' AND f.es_principal = 1 AND p.es_principal = 1))
UNION ALL
SELECT 9,
       'Toda región tiene al menos una Pokédex regional',
       (SELECT COUNT(*)
        FROM region r
        WHERE NOT EXISTS (SELECT 1 FROM pokedex_regional pr WHERE pr.id_region = r.id_region))
UNION ALL
SELECT 10,
       'Toda Pokédex regional registra al menos una especie',
       (SELECT COUNT(*)
        FROM pokedex_regional pr
        WHERE NOT EXISTS (SELECT 1 FROM numero_regional nr WHERE nr.id_pokedex = pr.id_pokedex))
UNION ALL
SELECT 11,
       'Ninguna especie evoluciona de sí misma ni forma un ciclo de evoluciones',
       (WITH RECURSIVE ascenso (origen, actual, pasos) AS (
          SELECT ev.numero_evolucion, ev.numero_preevolucion, 1
          FROM evolucion ev
          UNION ALL
          SELECT a.origen, ev.numero_preevolucion, a.pasos + 1
          FROM ascenso a
          JOIN evolucion ev ON ev.numero_evolucion = a.actual
          WHERE a.actual <> a.origen AND a.pasos < 20
        )
        SELECT COUNT(DISTINCT a.origen) FROM ascenso a WHERE a.actual = a.origen);


-- ═════════════════════════════ FUNCIONES ═════════════════════════════

DROP FUNCTION IF EXISTS fn_cantidad_ataques;
DROP FUNCTION IF EXISTS fn_etapa_evolutiva;

DELIMITER $$

-- Cuántos ataques puede aprender un pokémon. La usan la ficha y la consulta 6.
CREATE FUNCTION fn_cantidad_ataques(p_id_pokemon SMALLINT UNSIGNED)
RETURNS SMALLINT UNSIGNED
READS SQL DATA
COMMENT 'Cantidad de ataques que puede aprender un pokémon'
BEGIN
  RETURN (SELECT COUNT(*) FROM pokemon_ataque pa WHERE pa.id_pokemon = p_id_pokemon);
END$$

-- Etapa de una especie en su cadena evolutiva: sube por las preevoluciones contando pasos.
-- Bulbasaur = 1, Ivysaur = 2, Venusaur = 3. El límite de 10 pasos protege de un ciclo.
CREATE FUNCTION fn_etapa_evolutiva(p_numero SMALLINT UNSIGNED)
RETURNS TINYINT UNSIGNED
READS SQL DATA
COMMENT 'Etapa evolutiva de una especie (1 = no evoluciona de ninguna)'
BEGIN
  DECLARE v_etapa TINYINT UNSIGNED DEFAULT 1;
  DECLARE v_actual SMALLINT UNSIGNED DEFAULT p_numero;
  WHILE v_etapa < 10 AND EXISTS (SELECT 1 FROM evolucion ev WHERE ev.numero_evolucion = v_actual) DO
    SELECT ev.numero_preevolucion INTO v_actual FROM evolucion ev WHERE ev.numero_evolucion = v_actual;
    SET v_etapa = v_etapa + 1;
  END WHILE;
  RETURN v_etapa;
END$$

DELIMITER ;


-- ═════════════════════════════ PROCEDIMIENTOS ═════════════════════════════
--  Listas de identificadores (ataques, Pokédex regionales): texto con los números separados
--  por comas, por ejemplo '33,45,52'. FIND_IN_SET busca cada identificador en esa lista.
--  @responsable: variable de sesión con el nombre que escribió el usuario en la aplicación;
--  los triggers la copian en la auditoría.

DROP PROCEDURE IF EXISTS sp_crear_pokemon;
DROP PROCEDURE IF EXISTS sp_editar_pokemon;
DROP PROCEDURE IF EXISTS sp_eliminar_pokemon;

DELIMITER $$

CREATE PROCEDURE sp_crear_pokemon(
  IN  p_nombre               VARCHAR(30),
  IN  p_nombre_japones       VARCHAR(20),
  IN  p_nombre_romaji        VARCHAR(30),
  IN  p_categoria            VARCHAR(40),
  IN  p_descripcion          VARCHAR(300),
  IN  p_id_region            TINYINT UNSIGNED,
  IN  p_id_genero            TINYINT UNSIGNED,
  IN  p_es_legendario        BOOLEAN,
  IN  p_es_mitico            BOOLEAN,
  IN  p_altura_m             DECIMAL(4,1),
  IN  p_peso_kg              DECIMAL(5,1),
  IN  p_ps                   TINYINT UNSIGNED,
  IN  p_ataque               TINYINT UNSIGNED,
  IN  p_defensa              TINYINT UNSIGNED,
  IN  p_ataque_especial      TINYINT UNSIGNED,
  IN  p_defensa_especial     TINYINT UNSIGNED,
  IN  p_velocidad            TINYINT UNSIGNED,
  IN  p_id_tipo_1            TINYINT UNSIGNED,
  IN  p_id_tipo_2            TINYINT UNSIGNED,
  IN  p_id_habilidad_1       SMALLINT UNSIGNED,
  IN  p_id_habilidad_2       SMALLINT UNSIGNED,
  IN  p_id_habilidad_oculta  SMALLINT UNSIGNED,
  IN  p_ataques              TEXT,
  IN  p_pokedexes            VARCHAR(200),
  IN  p_numero_preevolucion  SMALLINT UNSIGNED,
  IN  p_id_metodo_evolucion  TINYINT UNSIGNED,
  IN  p_nivel_minimo         TINYINT UNSIGNED,
  IN  p_id_objeto            SMALLINT UNSIGNED,
  IN  p_responsable          VARCHAR(60),
  OUT p_numero_nacional      SMALLINT UNSIGNED
)
MODIFIES SQL DATA
COMMENT 'Crea una especie completa en una sola transacción y devuelve su número nacional'
BEGIN
  DECLARE v_numero SMALLINT UNSIGNED;
  DECLARE v_id SMALLINT UNSIGNED;
  DECLARE v_ataques TEXT DEFAULT REPLACE(COALESCE(p_ataques, ''), ' ', '');
  DECLARE v_pokedexes VARCHAR(200) DEFAULT REPLACE(COALESCE(p_pokedexes, ''), ' ', '');

  -- Si cualquier sentencia falla (una clave repetida, un CHECK, una clave foránea, un SIGNAL),
  -- se deshace todo lo hecho dentro de la transacción y el error llega a quien llamó.
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    SET @responsable = NULL;
    RESIGNAL;
  END;

  -- Validaciones que ninguna restricción puede hacer. Van antes de abrir la transacción.
  IF p_id_tipo_2 IS NOT NULL AND p_id_tipo_2 = p_id_tipo_1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El tipo secundario debe ser distinto del primario';
  END IF;
  IF p_id_habilidad_1 IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Elige al menos una habilidad';
  END IF;
  IF p_id_habilidad_2 = p_id_habilidad_1 OR p_id_habilidad_oculta IN (p_id_habilidad_1, p_id_habilidad_2) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Una misma habilidad no puede elegirse dos veces';
  END IF;
  IF v_ataques = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Elige al menos un ataque';
  END IF;

  START TRANSACTION;
  SET @responsable = NULLIF(TRIM(p_responsable), '');

  -- Número nacional: el siguiente al último registrado
  SELECT COALESCE(MAX(e.numero_nacional), 0) + 1 INTO v_numero FROM especie e FOR UPDATE;

  INSERT INTO especie (numero_nacional, nombre, nombre_japones, nombre_romaji, categoria, descripcion,
                       id_region, id_genero, es_legendario, es_mitico)
  VALUES (v_numero, TRIM(p_nombre), NULLIF(TRIM(p_nombre_japones), ''), NULLIF(TRIM(p_nombre_romaji), ''),
          TRIM(p_categoria), TRIM(p_descripcion), p_id_region, p_id_genero,
          COALESCE(p_es_legendario, FALSE), COALESCE(p_es_mitico, FALSE));

  -- Pokémon principal y su forma principal. Como en la fuente, llevan el mismo número que
  -- la especie; si ese número ya está ocupado, se toma el siguiente libre.
  SET v_id = v_numero;
  IF EXISTS (SELECT 1 FROM pokemon WHERE id_pokemon = v_id) OR EXISTS (SELECT 1 FROM forma WHERE id_forma = v_id) THEN
    SELECT GREATEST((SELECT MAX(id_pokemon) FROM pokemon), (SELECT MAX(id_forma) FROM forma)) + 1 INTO v_id;
  END IF;

  INSERT INTO pokemon (id_pokemon, numero_nacional, es_principal, altura_m, peso_kg, ps_base, ataque_base,
                       defensa_base, ataque_especial_base, defensa_especial_base, velocidad_base)
  VALUES (v_id, v_numero, TRUE, p_altura_m, p_peso_kg, p_ps, p_ataque, p_defensa,
          p_ataque_especial, p_defensa_especial, p_velocidad);

  INSERT INTO forma (id_forma, id_pokemon, nombre, id_categoria_forma, es_principal)
  SELECT v_id, v_id, 'Forma base', cf.id_categoria_forma, TRUE
  FROM categoria_forma cf
  WHERE cf.nombre = 'Forma base';

  INSERT INTO forma_tipo (id_forma, posicion, id_tipo) VALUES (v_id, 1, p_id_tipo_1);
  IF p_id_tipo_2 IS NOT NULL THEN
    INSERT INTO forma_tipo (id_forma, posicion, id_tipo) VALUES (v_id, 2, p_id_tipo_2);
  END IF;

  INSERT INTO pokemon_habilidad (id_pokemon, id_habilidad, es_oculta) VALUES (v_id, p_id_habilidad_1, FALSE);
  IF p_id_habilidad_2 IS NOT NULL THEN
    INSERT INTO pokemon_habilidad (id_pokemon, id_habilidad, es_oculta) VALUES (v_id, p_id_habilidad_2, FALSE);
  END IF;
  IF p_id_habilidad_oculta IS NOT NULL THEN
    INSERT INTO pokemon_habilidad (id_pokemon, id_habilidad, es_oculta) VALUES (v_id, p_id_habilidad_oculta, TRUE);
  END IF;

  INSERT INTO pokemon_ataque (id_pokemon, id_ataque)
  SELECT v_id, a.id_ataque
  FROM ataque a
  WHERE FIND_IN_SET(a.id_ataque, v_ataques) > 0;
  IF ROW_COUNT() = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ninguno de los ataques elegidos existe en el catálogo';
  END IF;

  -- En cada Pokédex regional elegida, la especie queda al final de la numeración
  INSERT INTO numero_regional (id_pokedex, numero_nacional, numero_regional)
  SELECT pr.id_pokedex, v_numero, COALESCE(MAX(nr.numero_regional), 0) + 1
  FROM pokedex_regional pr
  LEFT JOIN numero_regional nr ON nr.id_pokedex = pr.id_pokedex
  WHERE FIND_IN_SET(pr.id_pokedex, v_pokedexes) > 0
  GROUP BY pr.id_pokedex;

  IF p_numero_preevolucion IS NOT NULL THEN
    INSERT INTO evolucion (numero_evolucion, numero_preevolucion, id_metodo_evolucion, nivel_minimo, id_objeto)
    VALUES (v_numero, p_numero_preevolucion, COALESCE(p_id_metodo_evolucion, 1), p_nivel_minimo, p_id_objeto);
  END IF;

  SET @responsable = NULL;
  COMMIT;
  SET p_numero_nacional = v_numero;
END$$


CREATE PROCEDURE sp_editar_pokemon(
  IN  p_numero_nacional      SMALLINT UNSIGNED,
  IN  p_nombre               VARCHAR(30),
  IN  p_nombre_japones       VARCHAR(20),
  IN  p_nombre_romaji        VARCHAR(30),
  IN  p_categoria            VARCHAR(40),
  IN  p_descripcion          VARCHAR(300),
  IN  p_id_region            TINYINT UNSIGNED,
  IN  p_id_genero            TINYINT UNSIGNED,
  IN  p_es_legendario        BOOLEAN,
  IN  p_es_mitico            BOOLEAN,
  IN  p_altura_m             DECIMAL(4,1),
  IN  p_peso_kg              DECIMAL(5,1),
  IN  p_ps                   TINYINT UNSIGNED,
  IN  p_ataque               TINYINT UNSIGNED,
  IN  p_defensa              TINYINT UNSIGNED,
  IN  p_ataque_especial      TINYINT UNSIGNED,
  IN  p_defensa_especial     TINYINT UNSIGNED,
  IN  p_velocidad            TINYINT UNSIGNED,
  IN  p_id_tipo_1            TINYINT UNSIGNED,
  IN  p_id_tipo_2            TINYINT UNSIGNED,
  IN  p_id_habilidad_1       SMALLINT UNSIGNED,
  IN  p_id_habilidad_2       SMALLINT UNSIGNED,
  IN  p_id_habilidad_oculta  SMALLINT UNSIGNED,
  IN  p_ataques              TEXT,
  IN  p_pokedexes            VARCHAR(200),
  IN  p_numero_preevolucion  SMALLINT UNSIGNED,
  IN  p_id_metodo_evolucion  TINYINT UNSIGNED,
  IN  p_nivel_minimo         TINYINT UNSIGNED,
  IN  p_id_objeto            SMALLINT UNSIGNED,
  IN  p_responsable          VARCHAR(60)
)
MODIFIES SQL DATA
COMMENT 'Cambia los datos de una especie y de su pokémon y forma principales en una sola transacción'
BEGIN
  DECLARE v_id SMALLINT UNSIGNED;
  DECLARE v_forma SMALLINT UNSIGNED;
  DECLARE v_mensaje VARCHAR(200);
  DECLARE v_ataques TEXT DEFAULT REPLACE(p_ataques, ' ', '');
  DECLARE v_pokedexes VARCHAR(200) DEFAULT REPLACE(p_pokedexes, ' ', '');

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    SET @responsable = NULL;
    RESIGNAL;
  END;

  IF NOT EXISTS (SELECT 1 FROM especie WHERE numero_nacional = p_numero_nacional) THEN
    SET v_mensaje = CONCAT('No existe ninguna especie con el número ', p_numero_nacional);
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_mensaje;
  END IF;
  IF p_id_tipo_2 IS NOT NULL AND p_id_tipo_2 = p_id_tipo_1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El tipo secundario debe ser distinto del primario';
  END IF;
  IF p_id_habilidad_1 IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Elige al menos una habilidad';
  END IF;
  IF p_id_habilidad_2 = p_id_habilidad_1 OR p_id_habilidad_oculta IN (p_id_habilidad_1, p_id_habilidad_2) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Una misma habilidad no puede elegirse dos veces';
  END IF;

  START TRANSACTION;
  SET @responsable = NULLIF(TRIM(p_responsable), '');

  UPDATE especie
  SET nombre = TRIM(p_nombre),
      nombre_japones = NULLIF(TRIM(p_nombre_japones), ''),
      nombre_romaji = NULLIF(TRIM(p_nombre_romaji), ''),
      categoria = TRIM(p_categoria),
      descripcion = TRIM(p_descripcion),
      id_region = p_id_region,
      id_genero = p_id_genero,
      es_legendario = COALESCE(p_es_legendario, FALSE),
      es_mitico = COALESCE(p_es_mitico, FALSE)
  WHERE numero_nacional = p_numero_nacional;

  -- Medidas y estadísticas del pokémon principal (las megaevoluciones conservan las suyas)
  SELECT p.id_pokemon INTO v_id FROM pokemon p WHERE p.numero_nacional = p_numero_nacional AND p.es_principal = 1;
  UPDATE pokemon
  SET altura_m = p_altura_m, peso_kg = p_peso_kg, ps_base = p_ps, ataque_base = p_ataque,
      defensa_base = p_defensa, ataque_especial_base = p_ataque_especial,
      defensa_especial_base = p_defensa_especial, velocidad_base = p_velocidad
  WHERE id_pokemon = v_id;

  -- Tipos de la forma principal: se reemplazan los dos
  SELECT f.id_forma INTO v_forma FROM forma f WHERE f.id_pokemon = v_id AND f.es_principal = 1;
  DELETE FROM forma_tipo WHERE id_forma = v_forma;
  INSERT INTO forma_tipo (id_forma, posicion, id_tipo) VALUES (v_forma, 1, p_id_tipo_1);
  IF p_id_tipo_2 IS NOT NULL THEN
    INSERT INTO forma_tipo (id_forma, posicion, id_tipo) VALUES (v_forma, 2, p_id_tipo_2);
  END IF;

  -- Habilidades del pokémon principal: se reemplazan
  DELETE FROM pokemon_habilidad WHERE id_pokemon = v_id;
  INSERT INTO pokemon_habilidad (id_pokemon, id_habilidad, es_oculta) VALUES (v_id, p_id_habilidad_1, FALSE);
  IF p_id_habilidad_2 IS NOT NULL THEN
    INSERT INTO pokemon_habilidad (id_pokemon, id_habilidad, es_oculta) VALUES (v_id, p_id_habilidad_2, FALSE);
  END IF;
  IF p_id_habilidad_oculta IS NOT NULL THEN
    INSERT INTO pokemon_habilidad (id_pokemon, id_habilidad, es_oculta) VALUES (v_id, p_id_habilidad_oculta, TRUE);
  END IF;

  -- Ataques (NULL = no cambiarlos): quedan exactamente los de la lista
  IF p_ataques IS NOT NULL THEN
    DELETE FROM pokemon_ataque WHERE id_pokemon = v_id AND FIND_IN_SET(id_ataque, v_ataques) = 0;
    INSERT INTO pokemon_ataque (id_pokemon, id_ataque)
    SELECT v_id, a.id_ataque
    FROM ataque a
    LEFT JOIN pokemon_ataque ya ON ya.id_pokemon = v_id AND ya.id_ataque = a.id_ataque
    WHERE FIND_IN_SET(a.id_ataque, v_ataques) > 0
      AND ya.id_ataque IS NULL;
    IF (SELECT COUNT(*) FROM pokemon_ataque WHERE id_pokemon = v_id) = 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El Pokémon debe poder aprender al menos un ataque';
    END IF;
  END IF;

  -- Pokédex regionales (NULL = no cambiarlas): se quita de las que no están en la lista y se
  -- agrega al final de las nuevas
  IF p_pokedexes IS NOT NULL THEN
    DELETE FROM numero_regional WHERE numero_nacional = p_numero_nacional AND FIND_IN_SET(id_pokedex, v_pokedexes) = 0;
    INSERT INTO numero_regional (id_pokedex, numero_nacional, numero_regional)
    SELECT pr.id_pokedex, p_numero_nacional, COALESCE(MAX(nr.numero_regional), 0) + 1
    FROM pokedex_regional pr
    LEFT JOIN numero_regional nr ON nr.id_pokedex = pr.id_pokedex
    LEFT JOIN numero_regional ya ON ya.id_pokedex = pr.id_pokedex AND ya.numero_nacional = p_numero_nacional
    WHERE FIND_IN_SET(pr.id_pokedex, v_pokedexes) > 0
      AND ya.id_pokedex IS NULL
    GROUP BY pr.id_pokedex;
  END IF;

  -- Evolución: se borra, se cambia o se crea
  IF p_numero_preevolucion IS NULL THEN
    DELETE FROM evolucion WHERE numero_evolucion = p_numero_nacional;
  ELSEIF EXISTS (SELECT 1 FROM evolucion WHERE numero_evolucion = p_numero_nacional) THEN
    UPDATE evolucion
    SET numero_preevolucion = p_numero_preevolucion, id_metodo_evolucion = COALESCE(p_id_metodo_evolucion, 1),
        nivel_minimo = p_nivel_minimo, id_objeto = p_id_objeto
    WHERE numero_evolucion = p_numero_nacional;
  ELSE
    INSERT INTO evolucion (numero_evolucion, numero_preevolucion, id_metodo_evolucion, nivel_minimo, id_objeto)
    VALUES (p_numero_nacional, p_numero_preevolucion, COALESCE(p_id_metodo_evolucion, 1), p_nivel_minimo, p_id_objeto);
  END IF;

  SET @responsable = NULL;
  COMMIT;
END$$


CREATE PROCEDURE sp_eliminar_pokemon(
  IN p_numero_nacional  SMALLINT UNSIGNED,
  IN p_responsable      VARCHAR(60)
)
MODIFIES SQL DATA
COMMENT 'Borra una especie con todo lo que depende de ella; el trigger lo deja en la auditoría'
BEGIN
  DECLARE v_mensaje VARCHAR(200);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    SET @responsable = NULL;
    RESIGNAL;
  END;

  IF NOT EXISTS (SELECT 1 FROM especie WHERE numero_nacional = p_numero_nacional) THEN
    SET v_mensaje = CONCAT('No existe ninguna especie con el número ', p_numero_nacional);
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_mensaje;
  END IF;

  START TRANSACTION;
  SET @responsable = NULLIF(TRIM(p_responsable), '');
  -- ON DELETE CASCADE borra sus pokémon, formas, tipos, imágenes, voces, ataques, habilidades,
  -- números regionales y evoluciones. El trigger trg_especie_antes_borrar lo registra.
  DELETE FROM especie WHERE numero_nacional = p_numero_nacional;
  SET @responsable = NULL;
  COMMIT;
END$$

DELIMITER ;


-- ═════════════════════════════ TRIGGERS ═════════════════════════════
--  USER() es el usuario que se conectó a MySQL (pokedex_app@localhost si el cambio llegó desde
--  la página, root@localhost si fue desde Workbench). Las acciones en cascada de las claves
--  foráneas no disparan triggers: borrar una especie deja un solo registro, el de la especie,
--  y ese registro ya cuenta cuántas filas hijas se llevó con ella.

DROP TRIGGER IF EXISTS trg_especie_despues_insertar;
DROP TRIGGER IF EXISTS trg_especie_despues_actualizar;
DROP TRIGGER IF EXISTS trg_especie_antes_borrar;
DROP TRIGGER IF EXISTS trg_pokemon_despues_actualizar;
DROP TRIGGER IF EXISTS trg_pokemon_antes_borrar;
DROP TRIGGER IF EXISTS trg_ataque_antes_borrar;
DROP TRIGGER IF EXISTS trg_evolucion_antes_insertar;
DROP TRIGGER IF EXISTS trg_evolucion_antes_actualizar;

DELIMITER $$

CREATE TRIGGER trg_especie_despues_insertar
AFTER INSERT ON especie
FOR EACH ROW
BEGIN
  INSERT INTO auditoria (usuario_bd, responsable, accion, tabla, id_registro, descripcion)
  VALUES (USER(), LEFT(NULLIF(TRIM(@responsable), ''), 60), 'INSERT', 'especie', NEW.numero_nacional,
          LEFT(CONCAT('Nueva especie #', LPAD(NEW.numero_nacional, 4, '0'), ' ', NEW.nombre,
                      ' (', NEW.categoria, ', región ', (SELECT r.nombre FROM region r WHERE r.id_region = NEW.id_region), ')'), 600));
END$$

CREATE TRIGGER trg_especie_despues_actualizar
AFTER UPDATE ON especie
FOR EACH ROW
BEGIN
  DECLARE v_cambios VARCHAR(1000);
  -- Una entrada por cada columna que cambió. Se compara con COLLATE utf8mb4_bin para que
  -- un cambio de mayúsculas o de tildes también cuente.
  SET v_cambios = CONCAT_WS('; ',
    IF(NOT (OLD.numero_nacional <=> NEW.numero_nacional), CONCAT('número: ', OLD.numero_nacional, ' → ', NEW.numero_nacional), NULL),
    IF(NOT (OLD.nombre COLLATE utf8mb4_bin <=> NEW.nombre COLLATE utf8mb4_bin), CONCAT('nombre: ', OLD.nombre, ' → ', NEW.nombre), NULL),
    IF(NOT (OLD.nombre_japones <=> NEW.nombre_japones),
       CONCAT('nombre japonés: ', COALESCE(OLD.nombre_japones, '—') COLLATE utf8mb4_0900_ai_ci, ' → ',
              COALESCE(NEW.nombre_japones, '—') COLLATE utf8mb4_0900_ai_ci), NULL),
    IF(NOT (OLD.nombre_romaji COLLATE utf8mb4_bin <=> NEW.nombre_romaji COLLATE utf8mb4_bin),
       CONCAT('romaji: ', COALESCE(OLD.nombre_romaji, '—'), ' → ', COALESCE(NEW.nombre_romaji, '—')), NULL),
    IF(NOT (OLD.categoria COLLATE utf8mb4_bin <=> NEW.categoria COLLATE utf8mb4_bin), CONCAT('categoría: ', OLD.categoria, ' → ', NEW.categoria), NULL),
    IF(NOT (OLD.descripcion COLLATE utf8mb4_bin <=> NEW.descripcion COLLATE utf8mb4_bin), 'descripción reescrita', NULL),
    IF(NOT (OLD.id_region <=> NEW.id_region),
       CONCAT('región: ', (SELECT r.nombre FROM region r WHERE r.id_region = OLD.id_region), ' → ',
              (SELECT r.nombre FROM region r WHERE r.id_region = NEW.id_region)), NULL),
    IF(NOT (OLD.id_genero <=> NEW.id_genero),
       CONCAT('género: ', (SELECT g.nombre FROM genero g WHERE g.id_genero = OLD.id_genero), ' → ',
              (SELECT g.nombre FROM genero g WHERE g.id_genero = NEW.id_genero)), NULL),
    IF(NOT (OLD.es_legendario <=> NEW.es_legendario), CONCAT('legendario: ', IF(NEW.es_legendario, 'sí', 'no')), NULL),
    IF(NOT (OLD.es_mitico <=> NEW.es_mitico), CONCAT('mítico: ', IF(NEW.es_mitico, 'sí', 'no')), NULL));
  IF v_cambios <> '' THEN
    INSERT INTO auditoria (usuario_bd, responsable, accion, tabla, id_registro, descripcion)
    VALUES (USER(), LEFT(NULLIF(TRIM(@responsable), ''), 60), 'UPDATE', 'especie', NEW.numero_nacional,
            LEFT(CONCAT('Especie #', LPAD(NEW.numero_nacional, 4, '0'), ' ', NEW.nombre, ': ', v_cambios), 600));
  END IF;
END$$

-- BEFORE: así el registro puede contar las filas hijas que la cascada va a borrar. Si el borrado
-- fallara después, MySQL deshace la sentencia completa, también este registro.
CREATE TRIGGER trg_especie_antes_borrar
BEFORE DELETE ON especie
FOR EACH ROW
BEGIN
  DECLARE v_pokemon, v_formas, v_ataques, v_numeros, v_evoluciones INT;
  SELECT COUNT(*) INTO v_pokemon FROM pokemon p WHERE p.numero_nacional = OLD.numero_nacional;
  SELECT COUNT(*) INTO v_formas
  FROM forma f JOIN pokemon p ON p.id_pokemon = f.id_pokemon
  WHERE p.numero_nacional = OLD.numero_nacional;
  SELECT COUNT(*) INTO v_ataques
  FROM pokemon_ataque pa JOIN pokemon p ON p.id_pokemon = pa.id_pokemon
  WHERE p.numero_nacional = OLD.numero_nacional;
  SELECT COUNT(*) INTO v_numeros FROM numero_regional nr WHERE nr.numero_nacional = OLD.numero_nacional;
  SELECT COUNT(*) INTO v_evoluciones
  FROM evolucion ev
  WHERE ev.numero_evolucion = OLD.numero_nacional OR ev.numero_preevolucion = OLD.numero_nacional;
  INSERT INTO auditoria (usuario_bd, responsable, accion, tabla, id_registro, descripcion)
  VALUES (USER(), LEFT(NULLIF(TRIM(@responsable), ''), 60), 'DELETE', 'especie', OLD.numero_nacional,
          LEFT(CONCAT('Especie #', LPAD(OLD.numero_nacional, 4, '0'), ' ', OLD.nombre, ' (', OLD.categoria, '). Se borraron con ella: ',
                      v_pokemon, ' pokémon, ',
                      v_formas, IF(v_formas = 1, ' forma, ', ' formas, '),
                      v_ataques, IF(v_ataques = 1, ' ataque aprendido, ', ' ataques aprendidos, '),
                      v_numeros, IF(v_numeros = 1, ' número regional y ', ' números regionales y '),
                      v_evoluciones, IF(v_evoluciones = 1, ' enlace evolutivo.', ' enlaces evolutivos.')), 600));
END$$

CREATE TRIGGER trg_pokemon_despues_actualizar
AFTER UPDATE ON pokemon
FOR EACH ROW
BEGIN
  DECLARE v_cambios VARCHAR(600);
  SET v_cambios = CONCAT_WS(', ',
    IF(NOT (OLD.altura_m <=> NEW.altura_m), CONCAT('altura ', OLD.altura_m, ' → ', NEW.altura_m, ' m'), NULL),
    IF(NOT (OLD.peso_kg <=> NEW.peso_kg), CONCAT('peso ', COALESCE(OLD.peso_kg, '?'), ' → ', COALESCE(NEW.peso_kg, '?'), ' kg'), NULL),
    IF(NOT (OLD.ps_base <=> NEW.ps_base), CONCAT('PS ', OLD.ps_base, ' → ', NEW.ps_base), NULL),
    IF(NOT (OLD.ataque_base <=> NEW.ataque_base), CONCAT('Ataque ', OLD.ataque_base, ' → ', NEW.ataque_base), NULL),
    IF(NOT (OLD.defensa_base <=> NEW.defensa_base), CONCAT('Defensa ', OLD.defensa_base, ' → ', NEW.defensa_base), NULL),
    IF(NOT (OLD.ataque_especial_base <=> NEW.ataque_especial_base), CONCAT('At. especial ', OLD.ataque_especial_base, ' → ', NEW.ataque_especial_base), NULL),
    IF(NOT (OLD.defensa_especial_base <=> NEW.defensa_especial_base), CONCAT('Def. especial ', OLD.defensa_especial_base, ' → ', NEW.defensa_especial_base), NULL),
    IF(NOT (OLD.velocidad_base <=> NEW.velocidad_base), CONCAT('Velocidad ', OLD.velocidad_base, ' → ', NEW.velocidad_base), NULL),
    IF(NOT (OLD.es_principal <=> NEW.es_principal), CONCAT('principal: ', IF(NEW.es_principal, 'sí', 'no')), NULL));
  IF v_cambios <> '' THEN
    INSERT INTO auditoria (usuario_bd, responsable, accion, tabla, id_registro, descripcion)
    VALUES (USER(), LEFT(NULLIF(TRIM(@responsable), ''), 60), 'UPDATE', 'pokemon', NEW.id_pokemon,
            LEFT(CONCAT('Pokémon ', NEW.id_pokemon, ' (',
                        (SELECT e.nombre FROM especie e WHERE e.numero_nacional = NEW.numero_nacional), '): ', v_cambios), 600));
  END IF;
END$$

-- Solo se dispara al borrar un pokémon directamente (una megaevolución, por ejemplo). Si se borra
-- la especie, sus pokémon se van en cascada y el registro lo deja trg_especie_antes_borrar.
CREATE TRIGGER trg_pokemon_antes_borrar
BEFORE DELETE ON pokemon
FOR EACH ROW
BEGIN
  DECLARE v_formas, v_ataques INT;
  SELECT COUNT(*) INTO v_formas FROM forma f WHERE f.id_pokemon = OLD.id_pokemon;
  SELECT COUNT(*) INTO v_ataques FROM pokemon_ataque pa WHERE pa.id_pokemon = OLD.id_pokemon;
  INSERT INTO auditoria (usuario_bd, responsable, accion, tabla, id_registro, descripcion)
  VALUES (USER(), LEFT(NULLIF(TRIM(@responsable), ''), 60), 'DELETE', 'pokemon', OLD.id_pokemon,
          LEFT(CONCAT('Pokémon ', OLD.id_pokemon, ' (',
                      COALESCE((SELECT f.nombre FROM forma f WHERE f.id_pokemon = OLD.id_pokemon AND f.es_principal = 1), 'sin forma'),
                      ') de la especie ', (SELECT e.nombre FROM especie e WHERE e.numero_nacional = OLD.numero_nacional),
                      '. Se borraron con él: ',
                      v_formas, IF(v_formas = 1, ' forma y ', ' formas y '),
                      v_ataques, IF(v_ataques = 1, ' ataque aprendido.', ' ataques aprendidos.')), 600));
END$$

CREATE TRIGGER trg_ataque_antes_borrar
BEFORE DELETE ON ataque
FOR EACH ROW
BEGIN
  INSERT INTO auditoria (usuario_bd, responsable, accion, tabla, id_registro, descripcion)
  VALUES (USER(), LEFT(NULLIF(TRIM(@responsable), ''), 60), 'DELETE', 'ataque', OLD.id_ataque,
          LEFT(CONCAT('Ataque ', OLD.nombre, ' (', (SELECT t.nombre FROM tipo t WHERE t.id_tipo = OLD.id_tipo),
                      ', potencia ', COALESCE(OLD.potencia, '—'), '). Lo podían aprender ',
                      (SELECT COUNT(*) FROM pokemon_ataque pa WHERE pa.id_ataque = OLD.id_ataque), ' pokémon.'), 600));
END$$

-- ALERTA: una especie no puede evolucionar de sí misma ni cerrar un ciclo (A → B → A).
-- Un CHECK no puede hacerlo: compara dos columnas con claves foráneas en cascada y, para el
-- ciclo, necesita recorrer otras filas. El trigger sube por las preevoluciones y, si llega a la
-- especie que evoluciona, rechaza el cambio con SIGNAL (error 1644).
CREATE TRIGGER trg_evolucion_antes_insertar
BEFORE INSERT ON evolucion
FOR EACH ROW
BEGIN
  DECLARE v_actual SMALLINT UNSIGNED DEFAULT NEW.numero_preevolucion;
  DECLARE v_pasos TINYINT UNSIGNED DEFAULT 0;
  IF NEW.numero_evolucion = NEW.numero_preevolucion THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Una especie no puede evolucionar de sí misma';
  END IF;
  WHILE v_actual IS NOT NULL AND v_pasos < 20 DO
    IF v_actual = NEW.numero_evolucion THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Esa evolución formaría un ciclo: la especie terminaría evolucionando de sí misma';
    END IF;
    SET v_actual = (SELECT ev.numero_preevolucion FROM evolucion ev WHERE ev.numero_evolucion = v_actual);
    SET v_pasos = v_pasos + 1;
  END WHILE;
END$$

CREATE TRIGGER trg_evolucion_antes_actualizar
BEFORE UPDATE ON evolucion
FOR EACH ROW
BEGIN
  DECLARE v_actual SMALLINT UNSIGNED DEFAULT NEW.numero_preevolucion;
  DECLARE v_pasos TINYINT UNSIGNED DEFAULT 0;
  IF NEW.numero_evolucion = NEW.numero_preevolucion THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Una especie no puede evolucionar de sí misma';
  END IF;
  WHILE v_actual IS NOT NULL AND v_pasos < 20 DO
    IF v_actual = NEW.numero_evolucion THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Esa evolución formaría un ciclo: la especie terminaría evolucionando de sí misma';
    END IF;
    SET v_actual = (SELECT ev.numero_preevolucion FROM evolucion ev WHERE ev.numero_evolucion = v_actual);
    SET v_pasos = v_pasos + 1;
  END WHILE;
END$$

DELIMITER ;
