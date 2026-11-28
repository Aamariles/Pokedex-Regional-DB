-- ═══════════════════════════════════════════════════════════════════════════
--  POKÉDEX NACIONAL · Proyecto de Bases de Datos
--  Script 01 — ESTRUCTURA (DDL): base de datos, tablas, claves, restricciones e índices
--                                                                  MySQL 8.0
--
--  Modelo relacional normalizado hasta 3FN, y también hasta la Forma Normal de
--  Boyce-Codd (FNBC): en cada tabla, todo determinante de una dependencia funcional
--  es clave candidata (ver docs/normalizacion.md).
--
--  Jerarquía central:
--      especie (1.025)  →  pokemon (1.351)  →  forma (1.578)
--      "Charizard"         "Mega-Charizard X"   su aspecto, tipos e imágenes
--
--  22 tablas en ocho grupos:
--      1. Geografía ......... generacion, region, pokedex_regional
--      2. Catálogos ......... tipo, genero
--      3. Especies .......... especie, numero_regional, evolucion, metodo_evolucion, objeto
--      4. Variantes ......... pokemon
--      5. Formas ............ categoria_forma, forma, forma_tipo
--      6. Multimedia ........ imagen, voz
--      7. Ataques y habilidades ... categoria_ataque, ataque, pokemon_ataque,
--                                   habilidad, pokemon_habilidad
--      8. Auditoría ......... auditoria (la llenan los triggers del script 03)
--
--  Cada regla tiene nombre propio, y el prefijo dice de qué clase es:
--      pk_  clave primaria            fk_  clave foránea
--      uq_  clave única               ck_  regla CHECK sobre los valores
--      ix_  índice para acelerar consultas
--
--  Las reglas CHECK son de cinco clases:
--      · booleanos: solo admiten 0 y 1 (BOOLEAN es un TINYINT y, sin la regla, aceptaría un 2)
--      · números con rango: estadísticas, medidas, potencia, precisión, PP, nivel
--      · textos obligatorios: no pueden quedar en blanco
--      · rutas de archivo: dentro de su carpeta y con su extensión
--      · entre dos columnas: una especie no es legendaria y mítica a la vez
--  Ninguna usa una columna de clave foránea: MySQL no lo permite cuando la clave tiene
--  ON UPDATE CASCADE, porque la cascada la aplica el motor sin pasar por los CHECK.
--  Las reglas que sí necesitan esas columnas (una especie no evoluciona de sí misma)
--  las vigilan los triggers del script 03.
--
--  Políticas de las claves foráneas:
--      ON UPDATE CASCADE  en todas: si cambia un identificador, se corrige en las tablas hijas.
--      ON DELETE CASCADE  cuando la fila hija no tiene sentido sin la madre (las formas de un
--                         pokémon, los ataques que aprende, sus imágenes).
--      ON DELETE RESTRICT cuando la madre es un catálogo en uso: no se puede borrar un tipo,
--                         una región o un género mientras haya filas que lo usen.
--
--  Orden de ejecución: 01_esquema.sql → 02_datos.sql → 03_vistas_y_rutinas.sql
--  sql/05_pruebas_de_integridad.sql comprueba que MySQL hace cumplir estas reglas.
-- ═══════════════════════════════════════════════════════════════════════════

DROP DATABASE IF EXISTS pokedex;
CREATE DATABASE pokedex
  CHARACTER SET utf8mb4            -- Unicode completo: tildes, ñ, ♀ ♂ y japonés
  COLLATE utf8mb4_0900_ai_ci;      -- comparaciones sin distinguir mayúsculas ni tildes
USE pokedex;


-- ───────────────────────────────────────────────────────────────────────────
--  1. GEOGRAFÍA: generación → región → Pokédex regional
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE generacion (
  id_generacion  TINYINT UNSIGNED NOT NULL COMMENT 'Número de la generación (1 a 9)',
  nombre         VARCHAR(20)      NOT NULL COMMENT 'Nombre visible, p. ej. "Generación I"',
  CONSTRAINT pk_generacion        PRIMARY KEY (id_generacion),
  CONSTRAINT uq_generacion_nombre UNIQUE (nombre),
  CONSTRAINT ck_generacion_nombre CHECK (TRIM(nombre) <> '')
) ENGINE = InnoDB COMMENT = 'Generaciones de juegos de la saga principal';

CREATE TABLE region (
  id_region      TINYINT UNSIGNED NOT NULL COMMENT 'Identificador de la región',
  nombre         VARCHAR(20)      NOT NULL COMMENT 'Nombre de la región: Kanto, Johto, Hoenn…',
  id_generacion  TINYINT UNSIGNED NOT NULL COMMENT 'Generación en la que apareció la región',
  CONSTRAINT pk_region            PRIMARY KEY (id_region),
  CONSTRAINT uq_region_nombre     UNIQUE (nombre),
  CONSTRAINT fk_region_generacion FOREIGN KEY (id_generacion)
    REFERENCES generacion (id_generacion) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_region_nombre     CHECK (TRIM(nombre) <> '')
) ENGINE = InnoDB COMMENT = 'Regiones del mundo Pokémon';

-- Cada región tiene una o varias Pokédex regionales (sus "subregiones"): por ejemplo
-- Kalos se divide en Centro, Costa y Montaña, y Alola en sus cuatro islas.
CREATE TABLE pokedex_regional (
  id_pokedex   TINYINT UNSIGNED NOT NULL COMMENT 'Identificador de la Pokédex regional',
  id_region    TINYINT UNSIGNED NOT NULL COMMENT 'Región a la que pertenece',
  nombre       VARCHAR(40)      NOT NULL COMMENT 'Nombre: "Kalos Centro", "Isla de la Armadura"…',
  descripcion  VARCHAR(120)         NULL COMMENT 'Juegos en los que aparece esta Pokédex',
  CONSTRAINT pk_pokedex_regional        PRIMARY KEY (id_pokedex),
  CONSTRAINT uq_pokedex_regional_nombre UNIQUE (nombre),
  CONSTRAINT fk_pokedex_regional_region FOREIGN KEY (id_region)
    REFERENCES region (id_region) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_pokedex_regional_textos CHECK (TRIM(nombre) <> ''
                                           AND (descripcion IS NULL OR TRIM(descripcion) <> ''))
) ENGINE = InnoDB COMMENT = 'Pokédex regionales (subregiones) de cada región';


-- ───────────────────────────────────────────────────────────────────────────
--  2. CATÁLOGOS: tipos y géneros
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE tipo (
  id_tipo  TINYINT UNSIGNED NOT NULL COMMENT 'Identificador del tipo (1 a 18)',
  nombre   VARCHAR(20)      NOT NULL COMMENT 'Nombre del tipo: Fuego, Agua, Planta…',
  CONSTRAINT pk_tipo        PRIMARY KEY (id_tipo),
  CONSTRAINT uq_tipo_nombre UNIQUE (nombre),
  CONSTRAINT ck_tipo_nombre CHECK (TRIM(nombre) <> '')
) ENGINE = InnoDB COMMENT = 'Los 18 tipos elementales';

-- El género se guarda como catálogo, no como texto libre: la especie apunta a una de estas
-- cuatro filas y nadie puede escribir "macho", "Macho " o "masculino" por su cuenta.
CREATE TABLE genero (
  id_genero    TINYINT UNSIGNED NOT NULL COMMENT 'Identificador del género posible (1 a 4)',
  nombre       VARCHAR(20)      NOT NULL COMMENT 'Solo macho, Solo hembra, Macho y hembra, Sin género',
  descripcion  VARCHAR(120)     NOT NULL COMMENT 'Qué significa para la especie',
  CONSTRAINT pk_genero        PRIMARY KEY (id_genero),
  CONSTRAINT uq_genero_nombre UNIQUE (nombre),
  CONSTRAINT ck_genero_textos CHECK (TRIM(nombre) <> '' AND TRIM(descripcion) <> '')
) ENGINE = InnoDB COMMENT = 'Catálogo de géneros posibles de una especie';


-- ───────────────────────────────────────────────────────────────────────────
--  3. ESPECIE: una entrada de la Pokédex Nacional, sus números regionales
--     y sus evoluciones
-- ───────────────────────────────────────────────────────────────────────────

-- El nombre japonés es opcional (NULL) para las especies que se crean desde la aplicación;
-- las 1.025 especies oficiales lo tienen todas. Al ser UNIQUE, dos especies no lo comparten.
CREATE TABLE especie (
  numero_nacional  SMALLINT UNSIGNED NOT NULL COMMENT 'Número en la Pokédex Nacional (clave natural)',
  nombre           VARCHAR(30)       NOT NULL COMMENT 'Nombre en alfabeto latino',
  nombre_japones   VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
                                         NULL COMMENT 'Nombre original en japonés (katakana); NULL = sin registrar',
  nombre_romaji    VARCHAR(30)           NULL COMMENT 'Nombre japonés escrito con letras latinas',
  categoria        VARCHAR(40)       NOT NULL COMMENT 'Categoría de la Pokédex, p. ej. "Pokémon Semilla"',
  descripcion      VARCHAR(300)      NOT NULL COMMENT 'Texto descriptivo de la Pokédex',
  id_region        TINYINT UNSIGNED  NOT NULL COMMENT 'Región de origen',
  id_genero        TINYINT UNSIGNED  NOT NULL DEFAULT 3 COMMENT 'Género posible (3 = macho y hembra, el caso más común)',
  es_legendario    BOOLEAN           NOT NULL DEFAULT FALSE COMMENT '1 = Pokémon legendario',
  es_mitico        BOOLEAN           NOT NULL DEFAULT FALSE COMMENT '1 = Pokémon mítico (singular)',
  CONSTRAINT pk_especie                PRIMARY KEY (numero_nacional),
  CONSTRAINT uq_especie_nombre         UNIQUE (nombre),
  CONSTRAINT uq_especie_nombre_japones UNIQUE (nombre_japones),
  CONSTRAINT fk_especie_region         FOREIGN KEY (id_region)
    REFERENCES region (id_region) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_especie_genero         FOREIGN KEY (id_genero)
    REFERENCES genero (id_genero) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_especie_numero         CHECK (numero_nacional > 0),
  CONSTRAINT ck_especie_textos         CHECK (TRIM(nombre) <> '' AND TRIM(categoria) <> '' AND TRIM(descripcion) <> ''
                                          AND (nombre_japones IS NULL OR TRIM(nombre_japones) <> '')
                                          AND (nombre_romaji IS NULL OR TRIM(nombre_romaji) <> '')),
  CONSTRAINT ck_especie_booleanos      CHECK (es_legendario IN (0, 1) AND es_mitico IN (0, 1)),
  CONSTRAINT ck_especie_rareza         CHECK (NOT (es_legendario AND es_mitico))
) ENGINE = InnoDB COMMENT = 'Especies de la Pokédex Nacional';

-- Número de cada especie en cada Pokédex regional (relación N:M con atributo).
-- Es la relación "un Pokémon aparece en varias regiones": cada Pokédex regional pertenece a
-- una región, así que por aquí se sabe en qué regiones aparece cada especie (vista v_especie_region).
-- Tiene dos claves candidatas: (id_pokedex, numero_nacional) y (id_pokedex, numero_regional).
-- El número regional puede ser 0: Victini es el n.º 000 de la Pokédex de Teselia.
CREATE TABLE numero_regional (
  id_pokedex       TINYINT UNSIGNED  NOT NULL COMMENT 'Pokédex regional',
  numero_nacional  SMALLINT UNSIGNED NOT NULL COMMENT 'Especie',
  numero_regional  SMALLINT UNSIGNED NOT NULL COMMENT 'Número de la especie dentro de esa Pokédex regional',
  CONSTRAINT pk_numero_regional         PRIMARY KEY (id_pokedex, numero_nacional),
  CONSTRAINT uq_numero_regional_numero  UNIQUE (id_pokedex, numero_regional),
  CONSTRAINT fk_numero_regional_pokedex FOREIGN KEY (id_pokedex)
    REFERENCES pokedex_regional (id_pokedex) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_numero_regional_especie FOREIGN KEY (numero_nacional)
    REFERENCES especie (numero_nacional) ON UPDATE CASCADE ON DELETE CASCADE,
  INDEX ix_numero_regional_por_especie (numero_nacional, id_pokedex)
) ENGINE = InnoDB COMMENT = 'Número regional de cada especie en cada Pokédex regional (N:M especie-región)';

CREATE TABLE metodo_evolucion (
  id_metodo_evolucion  TINYINT UNSIGNED NOT NULL COMMENT 'Identificador del método',
  nombre               VARCHAR(60)      NOT NULL COMMENT 'Subir de nivel, Usar un objeto, Intercambio…',
  CONSTRAINT pk_metodo_evolucion        PRIMARY KEY (id_metodo_evolucion),
  CONSTRAINT uq_metodo_evolucion_nombre UNIQUE (nombre),
  CONSTRAINT ck_metodo_evolucion_nombre CHECK (TRIM(nombre) <> '')
) ENGINE = InnoDB COMMENT = 'Catálogo de formas de evolucionar';

CREATE TABLE objeto (
  id_objeto  SMALLINT UNSIGNED NOT NULL COMMENT 'Identificador del objeto',
  nombre     VARCHAR(40)       NOT NULL COMMENT 'Nombre del objeto: Piedra Fuego, Revestimiento Metálico…',
  CONSTRAINT pk_objeto        PRIMARY KEY (id_objeto),
  CONSTRAINT uq_objeto_nombre UNIQUE (nombre),
  CONSTRAINT ck_objeto_nombre CHECK (TRIM(nombre) <> '')
) ENGINE = InnoDB COMMENT = 'Objetos que se usan o se llevan equipados para evolucionar';

-- Relación entre una especie y su preevolución (relación de la tabla especie consigo misma).
-- Cada especie evoluciona de una sola, por eso la clave es numero_evolucion; una especie puede
-- tener varias evoluciones (Eevee tiene ocho). Que no evolucione de sí misma ni forme ciclos lo
-- vigilan los triggers trg_evolucion_antes_insertar y trg_evolucion_antes_actualizar (script 03).
CREATE TABLE evolucion (
  numero_evolucion     SMALLINT UNSIGNED NOT NULL COMMENT 'Especie que resulta de la evolución',
  numero_preevolucion  SMALLINT UNSIGNED NOT NULL COMMENT 'Especie de la que evoluciona',
  id_metodo_evolucion  TINYINT UNSIGNED  NOT NULL DEFAULT 1 COMMENT 'Cómo evoluciona (1 = subir de nivel)',
  nivel_minimo         TINYINT UNSIGNED      NULL COMMENT 'Nivel mínimo (NULL = no depende del nivel)',
  id_objeto            SMALLINT UNSIGNED     NULL COMMENT 'Objeto que se usa o se lleva equipado (NULL = ninguno)',
  CONSTRAINT pk_evolucion              PRIMARY KEY (numero_evolucion),
  CONSTRAINT fk_evolucion_evolucion    FOREIGN KEY (numero_evolucion)
    REFERENCES especie (numero_nacional) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_evolucion_preevolucion FOREIGN KEY (numero_preevolucion)
    REFERENCES especie (numero_nacional) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_evolucion_metodo       FOREIGN KEY (id_metodo_evolucion)
    REFERENCES metodo_evolucion (id_metodo_evolucion) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_evolucion_objeto       FOREIGN KEY (id_objeto)
    REFERENCES objeto (id_objeto) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_evolucion_nivel        CHECK (nivel_minimo IS NULL OR nivel_minimo BETWEEN 1 AND 100),
  INDEX ix_evolucion_por_preevolucion (numero_preevolucion)
) ENGINE = InnoDB COMMENT = 'Evoluciones: qué especie evoluciona de cuál, y cómo';


-- ───────────────────────────────────────────────────────────────────────────
--  4. POKEMON: cada variante de una especie con estadísticas propias
--     (la especie Charizard tiene 4: Charizard, Mega X, Mega Y y Gigamax)
-- ───────────────────────────────────────────────────────────────────────────

-- uq_pokemon_un_principal limita a uno el pokémon principal de cada especie. La expresión
-- vale 1 en la fila principal y NULL en las demás; como una clave única admite varios NULL,
-- solo las filas principales compiten entre sí (índice con expresión, MySQL 8.0.13 o superior).
CREATE TABLE pokemon (
  id_pokemon             SMALLINT UNSIGNED NOT NULL COMMENT 'Identificador del pokémon',
  numero_nacional        SMALLINT UNSIGNED NOT NULL COMMENT 'Especie a la que pertenece',
  es_principal           BOOLEAN           NOT NULL COMMENT '1 = variante normal de la especie',
  altura_m               DECIMAL(4,1)      NOT NULL COMMENT 'Altura en metros',
  peso_kg                DECIMAL(5,1)          NULL COMMENT 'Peso en kilogramos (NULL = desconocido)',
  ps_base                TINYINT UNSIGNED  NOT NULL COMMENT 'Estadística base: Puntos de Salud',
  ataque_base            TINYINT UNSIGNED  NOT NULL COMMENT 'Estadística base: Ataque',
  defensa_base           TINYINT UNSIGNED  NOT NULL COMMENT 'Estadística base: Defensa',
  ataque_especial_base   TINYINT UNSIGNED  NOT NULL COMMENT 'Estadística base: Ataque Especial',
  defensa_especial_base  TINYINT UNSIGNED  NOT NULL COMMENT 'Estadística base: Defensa Especial',
  velocidad_base         TINYINT UNSIGNED  NOT NULL COMMENT 'Estadística base: Velocidad',
  CONSTRAINT pk_pokemon              PRIMARY KEY (id_pokemon),
  CONSTRAINT uq_pokemon_un_principal UNIQUE (numero_nacional, (CASE WHEN es_principal = 1 THEN 1 END)),
  CONSTRAINT fk_pokemon_especie      FOREIGN KEY (numero_nacional)
    REFERENCES especie (numero_nacional) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT ck_pokemon_principal    CHECK (es_principal IN (0, 1)),
  CONSTRAINT ck_pokemon_medidas      CHECK (altura_m > 0 AND (peso_kg IS NULL OR peso_kg > 0)),
  CONSTRAINT ck_pokemon_stats        CHECK (ps_base > 0 AND ataque_base > 0 AND defensa_base > 0
                                        AND ataque_especial_base > 0 AND defensa_especial_base > 0
                                        AND velocidad_base > 0)
) ENGINE = InnoDB COMMENT = 'Variantes de cada especie con medidas y estadísticas propias';


-- ───────────────────────────────────────────────────────────────────────────
--  5. FORMA: cada aspecto visual de un pokémon, con sus tipos e imágenes
--     (el pokémon Unown tiene 28 formas, una por letra)
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE categoria_forma (
  id_categoria_forma  TINYINT UNSIGNED NOT NULL COMMENT 'Identificador de la categoría',
  nombre              VARCHAR(30)      NOT NULL COMMENT 'Forma base, Megaevolución, Gigamax, Forma regional, Forma alternativa',
  CONSTRAINT pk_categoria_forma        PRIMARY KEY (id_categoria_forma),
  CONSTRAINT uq_categoria_forma_nombre UNIQUE (nombre),
  CONSTRAINT ck_categoria_forma_nombre CHECK (TRIM(nombre) <> '')
) ENGINE = InnoDB COMMENT = 'Clasificación de las formas';

-- uq_forma_una_principal limita a una la forma principal de cada pokémon, con la misma
-- técnica que uq_pokemon_un_principal.
CREATE TABLE forma (
  id_forma            SMALLINT UNSIGNED NOT NULL COMMENT 'Identificador de la forma',
  id_pokemon          SMALLINT UNSIGNED NOT NULL COMMENT 'Pokémon al que pertenece',
  nombre              VARCHAR(60)       NOT NULL COMMENT 'Nombre de la forma: "Mega-Charizard X", "Forma de Alola"…',
  id_categoria_forma  TINYINT UNSIGNED  NOT NULL COMMENT 'Categoría de la forma',
  es_principal        BOOLEAN           NOT NULL COMMENT '1 = forma por defecto del pokémon',
  CONSTRAINT pk_forma               PRIMARY KEY (id_forma),
  CONSTRAINT uq_forma_nombre        UNIQUE (id_pokemon, nombre),
  CONSTRAINT uq_forma_una_principal UNIQUE (id_pokemon, (CASE WHEN es_principal = 1 THEN 1 END)),
  CONSTRAINT fk_forma_pokemon       FOREIGN KEY (id_pokemon)
    REFERENCES pokemon (id_pokemon) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_forma_categoria     FOREIGN KEY (id_categoria_forma)
    REFERENCES categoria_forma (id_categoria_forma) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_forma_nombre        CHECK (TRIM(nombre) <> ''),
  CONSTRAINT ck_forma_principal     CHECK (es_principal IN (0, 1))
) ENGINE = InnoDB COMMENT = 'Formas (aspectos) de cada pokémon';

-- Tipos de cada forma: uno o dos. La posición 1 es el tipo primario.
-- Dos claves candidatas: (id_forma, posicion) y (id_forma, id_tipo).
CREATE TABLE forma_tipo (
  id_forma  SMALLINT UNSIGNED NOT NULL COMMENT 'Forma',
  posicion  TINYINT UNSIGNED  NOT NULL DEFAULT 1 COMMENT '1 = tipo primario, 2 = tipo secundario',
  id_tipo   TINYINT UNSIGNED  NOT NULL COMMENT 'Tipo',
  CONSTRAINT pk_forma_tipo        PRIMARY KEY (id_forma, posicion),
  CONSTRAINT uq_forma_tipo_tipo   UNIQUE (id_forma, id_tipo),
  CONSTRAINT fk_forma_tipo_forma  FOREIGN KEY (id_forma)
    REFERENCES forma (id_forma) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_forma_tipo_tipo   FOREIGN KEY (id_tipo)
    REFERENCES tipo (id_tipo) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_forma_tipo_posicion CHECK (posicion IN (1, 2)),
  INDEX ix_forma_tipo_por_tipo (id_tipo, id_forma)
) ENGINE = InnoDB COMMENT = 'Tipos de cada forma (relación N:M entre forma y tipo)';


-- ───────────────────────────────────────────────────────────────────────────
--  6. MULTIMEDIA: los archivos viven en disco y la base guarda su ruta
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE imagen (
  id_forma       SMALLINT UNSIGNED NOT NULL COMMENT 'Forma que muestra la imagen',
  es_variocolor  BOOLEAN           NOT NULL DEFAULT FALSE COMMENT '0 = color normal, 1 = variocolor (shiny)',
  ruta           VARCHAR(120)      NOT NULL COMMENT 'Ruta del archivo PNG dentro de la carpeta public/',
  CONSTRAINT pk_imagen            PRIMARY KEY (id_forma, es_variocolor),
  CONSTRAINT fk_imagen_forma      FOREIGN KEY (id_forma)
    REFERENCES forma (id_forma) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT ck_imagen_variocolor CHECK (es_variocolor IN (0, 1)),
  CONSTRAINT ck_imagen_ruta       CHECK (ruta LIKE 'media/imagenes/%.png')
) ENGINE = InnoDB COMMENT = 'Imágenes de cada forma: normal y variocolor';

CREATE TABLE voz (
  id_pokemon  SMALLINT UNSIGNED NOT NULL COMMENT 'Pokémon al que pertenece el grito',
  es_clasica  BOOLEAN           NOT NULL DEFAULT FALSE COMMENT '0 = voz actual, 1 = voz clásica de los primeros juegos',
  ruta        VARCHAR(120)      NOT NULL COMMENT 'Ruta del archivo OGG dentro de la carpeta public/',
  CONSTRAINT pk_voz          PRIMARY KEY (id_pokemon, es_clasica),
  CONSTRAINT fk_voz_pokemon  FOREIGN KEY (id_pokemon)
    REFERENCES pokemon (id_pokemon) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT ck_voz_clasica  CHECK (es_clasica IN (0, 1)),
  CONSTRAINT ck_voz_ruta     CHECK (ruta LIKE 'media/voces/%.ogg')
) ENGINE = InnoDB COMMENT = 'Voces (gritos) de cada pokémon: actual y clásica';


-- ───────────────────────────────────────────────────────────────────────────
--  7. ATAQUES Y HABILIDADES
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE categoria_ataque (
  id_categoria_ataque  TINYINT UNSIGNED NOT NULL COMMENT 'Identificador de la categoría',
  nombre               VARCHAR(20)      NOT NULL COMMENT 'Estado, Físico o Especial',
  CONSTRAINT pk_categoria_ataque        PRIMARY KEY (id_categoria_ataque),
  CONSTRAINT uq_categoria_ataque_nombre UNIQUE (nombre),
  CONSTRAINT ck_categoria_ataque_nombre CHECK (TRIM(nombre) <> '')
) ENGINE = InnoDB COMMENT = 'Categorías de ataque';

-- El nombre por sí solo no es único: los Movimientos Z existen en versión física y
-- especial con el mismo nombre. La clave candidata alterna es (nombre, id_categoria_ataque).
-- ix_ataque_por_tipo_y_potencia sirve al ranking de ataques por poder dentro de cada tipo.
CREATE TABLE ataque (
  id_ataque            SMALLINT UNSIGNED NOT NULL COMMENT 'Identificador del ataque',
  nombre               VARCHAR(40)       NOT NULL COMMENT 'Nombre del ataque',
  id_tipo              TINYINT UNSIGNED  NOT NULL COMMENT 'Tipo del ataque',
  id_categoria_ataque  TINYINT UNSIGNED  NOT NULL COMMENT 'Estado, Físico o Especial',
  potencia             SMALLINT UNSIGNED     NULL COMMENT 'Potencia o poder (NULL = no hace daño directo o es variable)',
  precision_pct        TINYINT UNSIGNED      NULL COMMENT 'Precisión en % (NULL = nunca falla)',
  pp                   TINYINT UNSIGNED  NOT NULL COMMENT 'Puntos de Poder: veces que se puede usar',
  id_generacion        TINYINT UNSIGNED  NOT NULL COMMENT 'Generación en la que apareció el ataque',
  CONSTRAINT pk_ataque            PRIMARY KEY (id_ataque),
  CONSTRAINT uq_ataque_nombre     UNIQUE (nombre, id_categoria_ataque),
  CONSTRAINT fk_ataque_tipo       FOREIGN KEY (id_tipo)
    REFERENCES tipo (id_tipo) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ataque_categoria  FOREIGN KEY (id_categoria_ataque)
    REFERENCES categoria_ataque (id_categoria_ataque) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ataque_generacion FOREIGN KEY (id_generacion)
    REFERENCES generacion (id_generacion) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_ataque_nombre     CHECK (TRIM(nombre) <> ''),
  CONSTRAINT ck_ataque_potencia   CHECK (potencia IS NULL OR potencia > 0),
  CONSTRAINT ck_ataque_precision  CHECK (precision_pct IS NULL OR precision_pct BETWEEN 1 AND 100),
  CONSTRAINT ck_ataque_pp         CHECK (pp > 0),
  INDEX ix_ataque_por_tipo_y_potencia (id_tipo, potencia)
) ENGINE = InnoDB COMMENT = 'Catálogo de ataques (movimientos)';

-- Todos los ataques que cada pokémon puede aprender en cualquier juego (relación N:M pura).
CREATE TABLE pokemon_ataque (
  id_pokemon  SMALLINT UNSIGNED NOT NULL COMMENT 'Pokémon',
  id_ataque   SMALLINT UNSIGNED NOT NULL COMMENT 'Ataque que puede aprender',
  CONSTRAINT pk_pokemon_ataque         PRIMARY KEY (id_pokemon, id_ataque),
  CONSTRAINT fk_pokemon_ataque_pokemon FOREIGN KEY (id_pokemon)
    REFERENCES pokemon (id_pokemon) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_pokemon_ataque_ataque  FOREIGN KEY (id_ataque)
    REFERENCES ataque (id_ataque) ON UPDATE CASCADE ON DELETE CASCADE,
  INDEX ix_pokemon_ataque_por_ataque (id_ataque, id_pokemon)
) ENGINE = InnoDB COMMENT = 'Ataques que puede aprender cada pokémon';

CREATE TABLE habilidad (
  id_habilidad   SMALLINT UNSIGNED NOT NULL COMMENT 'Identificador de la habilidad',
  nombre         VARCHAR(40)       NOT NULL COMMENT 'Nombre de la habilidad: Espesura, Mar Llamas…',
  descripcion    VARCHAR(200)          NULL COMMENT 'Efecto en combate (NULL = sin descripción registrada)',
  id_generacion  TINYINT UNSIGNED  NOT NULL COMMENT 'Generación en la que apareció la habilidad',
  CONSTRAINT pk_habilidad            PRIMARY KEY (id_habilidad),
  CONSTRAINT uq_habilidad_nombre     UNIQUE (nombre),
  CONSTRAINT fk_habilidad_generacion FOREIGN KEY (id_generacion)
    REFERENCES generacion (id_generacion) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_habilidad_textos     CHECK (TRIM(nombre) <> '' AND (descripcion IS NULL OR TRIM(descripcion) <> ''))
) ENGINE = InnoDB COMMENT = 'Catálogo de habilidades';

-- Habilidades de cada pokémon (relación N:M con atributo): una o dos normales y, a veces, una
-- oculta. uq_pokemon_habilidad_una_oculta impide una segunda habilidad oculta, con la misma
-- técnica que uq_pokemon_un_principal.
CREATE TABLE pokemon_habilidad (
  id_pokemon    SMALLINT UNSIGNED NOT NULL COMMENT 'Pokémon',
  id_habilidad  SMALLINT UNSIGNED NOT NULL COMMENT 'Habilidad que puede tener',
  es_oculta     BOOLEAN           NOT NULL DEFAULT FALSE COMMENT '1 = habilidad oculta',
  CONSTRAINT pk_pokemon_habilidad            PRIMARY KEY (id_pokemon, id_habilidad),
  CONSTRAINT uq_pokemon_habilidad_una_oculta UNIQUE (id_pokemon, (CASE WHEN es_oculta = 1 THEN 1 END)),
  CONSTRAINT fk_pokemon_habilidad_pokemon    FOREIGN KEY (id_pokemon)
    REFERENCES pokemon (id_pokemon) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_pokemon_habilidad_habilidad  FOREIGN KEY (id_habilidad)
    REFERENCES habilidad (id_habilidad) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_pokemon_habilidad_oculta     CHECK (es_oculta IN (0, 1)),
  INDEX ix_pokemon_habilidad_por_habilidad (id_habilidad, id_pokemon)
) ENGINE = InnoDB COMMENT = 'Habilidades de cada pokémon (relación N:M entre pokémon y habilidad)';


-- ───────────────────────────────────────────────────────────────────────────
--  8. AUDITORÍA: quién, cuándo y qué se creó, cambió o borró
--     No tiene claves foráneas a propósito: el registro de un borrado tiene que
--     sobrevivir a la fila borrada. Solo la llenan los triggers del script 03.
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE auditoria (
  id_auditoria  INT UNSIGNED  NOT NULL AUTO_INCREMENT COMMENT 'Número consecutivo del registro',
  fecha         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Cuándo ocurrió el cambio',
  usuario_bd    VARCHAR(100)  NOT NULL DEFAULT (USER()) COMMENT 'Usuario de MySQL que hizo el cambio (usuario@equipo)',
  responsable   VARCHAR(60)       NULL COMMENT 'Nombre que escribió quien hizo el cambio en la aplicación',
  accion        VARCHAR(10)   NOT NULL COMMENT 'INSERT, UPDATE o DELETE',
  tabla         VARCHAR(30)   NOT NULL COMMENT 'Tabla afectada',
  id_registro   VARCHAR(20)   NOT NULL COMMENT 'Clave del registro afectado',
  descripcion   VARCHAR(600)  NOT NULL COMMENT 'Qué se creó, cambió o borró',
  CONSTRAINT pk_auditoria        PRIMARY KEY (id_auditoria),
  CONSTRAINT ck_auditoria_accion CHECK (accion IN ('INSERT', 'UPDATE', 'DELETE')),
  CONSTRAINT ck_auditoria_textos CHECK (TRIM(usuario_bd) <> '' AND TRIM(tabla) <> '' AND TRIM(id_registro) <> ''
                                    AND TRIM(descripcion) <> '' AND (responsable IS NULL OR TRIM(responsable) <> '')),
  INDEX ix_auditoria_fecha (fecha),
  INDEX ix_auditoria_registro (tabla, id_registro)
) ENGINE = InnoDB COMMENT = 'Registro de cambios hecho por los triggers: quién, cuándo y qué';
