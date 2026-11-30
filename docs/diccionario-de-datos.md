# Diccionario de datos

La base `pokedex` (MySQL 8.0, juego de caracteres `utf8mb4`, colación `utf8mb4_0900_ai_ci`) tiene **22 tablas** con **90 columnas** y **98 restricciones con nombre**: 22 claves primarias, 19 claves únicas, 25 claves foráneas y 32 reglas `CHECK`. Además tiene 8 índices declarados aparte, 5 vistas, 2 funciones, 3 procedimientos y 8 triggers.

Este documento se genera a partir de `sql/01_esquema.sql` con `node docs/herramientas/documentos.js`: la descripción de cada columna es su `COMMENT` en el script.

Columna **Clave**: **PK** clave primaria, **FK** clave foránea (con la tabla y columna a la que apunta), **UK** clave única, **UK (compuesta)** parte de una clave única de varias columnas.

## Resumen por tabla

| Tabla | Qué guarda | Columnas | Restricciones |
| --- | --- | --- | --- |
| `generacion` | Generaciones de juegos de la saga principal | 2 | 3 |
| `region` | Regiones del mundo Pokémon | 3 | 4 |
| `pokedex_regional` | Pokédex regionales (subregiones) de cada región | 4 | 4 |
| `tipo` | Los 18 tipos elementales | 2 | 3 |
| `genero` | Catálogo de géneros posibles de una especie | 3 | 3 |
| `especie` | Especies de la Pokédex Nacional | 10 | 9 |
| `numero_regional` | Número regional de cada especie en cada Pokédex regional (N:M especie-región) | 3 | 4 |
| `metodo_evolucion` | Catálogo de formas de evolucionar | 2 | 3 |
| `objeto` | Objetos que se usan o se llevan equipados para evolucionar | 2 | 3 |
| `evolucion` | Evoluciones: qué especie evoluciona de cuál, y cómo | 5 | 6 |
| `pokemon` | Variantes de cada especie con medidas y estadísticas propias | 11 | 6 |
| `categoria_forma` | Clasificación de las formas | 2 | 3 |
| `forma` | Formas (aspectos) de cada pokémon | 5 | 7 |
| `forma_tipo` | Tipos de cada forma (relación N:M entre forma y tipo) | 3 | 5 |
| `imagen` | Imágenes de cada forma: normal y variocolor | 3 | 4 |
| `voz` | Voces (gritos) de cada pokémon: actual y clásica | 3 | 4 |
| `categoria_ataque` | Categorías de ataque | 2 | 3 |
| `ataque` | Catálogo de ataques (movimientos) | 8 | 9 |
| `pokemon_ataque` | Ataques que puede aprender cada pokémon | 2 | 3 |
| `habilidad` | Catálogo de habilidades | 4 | 4 |
| `pokemon_habilidad` | Habilidades de cada pokémon (relación N:M entre pokémon y habilidad) | 3 | 5 |
| `auditoria` | Registro de cambios hecho por los triggers: quién, cuándo y qué | 8 | 3 |

## `generacion`

Generaciones de juegos de la saga principal.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_generacion` | TINYINT UNSIGNED | No | PK |  | Número de la generación (1 a 9) |
| `nombre` | VARCHAR(20) | No | UK |  | Nombre visible, p. ej. "Generación I" |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_generacion` | PRIMARY KEY | (id_generacion) |
| `uq_generacion_nombre` | UNIQUE | (nombre) |
| `ck_generacion_nombre` | CHECK | TRIM(nombre) <> '' |

## `region`

Regiones del mundo Pokémon.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_region` | TINYINT UNSIGNED | No | PK |  | Identificador de la región |
| `nombre` | VARCHAR(20) | No | UK |  | Nombre de la región: Kanto, Johto, Hoenn… |
| `id_generacion` | TINYINT UNSIGNED | No | FK → generacion.id_generacion |  | Generación en la que apareció la región |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_region` | PRIMARY KEY | (id_region) |
| `uq_region_nombre` | UNIQUE | (nombre) |
| `fk_region_generacion` | FOREIGN KEY | (id_generacion) → generacion (id_generacion); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `ck_region_nombre` | CHECK | TRIM(nombre) <> '' |

## `pokedex_regional`

Pokédex regionales (subregiones) de cada región.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_pokedex` | TINYINT UNSIGNED | No | PK |  | Identificador de la Pokédex regional |
| `id_region` | TINYINT UNSIGNED | No | FK → region.id_region |  | Región a la que pertenece |
| `nombre` | VARCHAR(40) | No | UK |  | Nombre: "Kalos Centro", "Isla de la Armadura"… |
| `descripcion` | VARCHAR(120) | Sí |  |  | Juegos en los que aparece esta Pokédex |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_pokedex_regional` | PRIMARY KEY | (id_pokedex) |
| `uq_pokedex_regional_nombre` | UNIQUE | (nombre) |
| `fk_pokedex_regional_region` | FOREIGN KEY | (id_region) → region (id_region); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `ck_pokedex_regional_textos` | CHECK | TRIM(nombre) <> '' AND (descripcion IS NULL OR TRIM(descripcion) <> '') |

## `tipo`

Los 18 tipos elementales.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_tipo` | TINYINT UNSIGNED | No | PK |  | Identificador del tipo (1 a 18) |
| `nombre` | VARCHAR(20) | No | UK |  | Nombre del tipo: Fuego, Agua, Planta… |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_tipo` | PRIMARY KEY | (id_tipo) |
| `uq_tipo_nombre` | UNIQUE | (nombre) |
| `ck_tipo_nombre` | CHECK | TRIM(nombre) <> '' |

## `genero`

Catálogo de géneros posibles de una especie.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_genero` | TINYINT UNSIGNED | No | PK |  | Identificador del género posible (1 a 4) |
| `nombre` | VARCHAR(20) | No | UK |  | Solo macho, Solo hembra, Macho y hembra, Sin género |
| `descripcion` | VARCHAR(120) | No |  |  | Qué significa para la especie |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_genero` | PRIMARY KEY | (id_genero) |
| `uq_genero_nombre` | UNIQUE | (nombre) |
| `ck_genero_textos` | CHECK | TRIM(nombre) <> '' AND TRIM(descripcion) <> '' |

## `especie`

Especies de la Pokédex Nacional.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `numero_nacional` | SMALLINT UNSIGNED | No | PK |  | Número en la Pokédex Nacional (clave natural) |
| `nombre` | VARCHAR(30) | No | UK |  | Nombre en alfabeto latino |
| `nombre_japones` | VARCHAR(20) | Sí | UK |  | Nombre original en japonés (katakana); NULL = sin registrar |
| `nombre_romaji` | VARCHAR(30) | Sí |  |  | Nombre japonés escrito con letras latinas |
| `categoria` | VARCHAR(40) | No |  |  | Categoría de la Pokédex, p. ej. "Pokémon Semilla" |
| `descripcion` | VARCHAR(300) | No |  |  | Texto descriptivo de la Pokédex |
| `id_region` | TINYINT UNSIGNED | No | FK → region.id_region |  | Región de origen |
| `id_genero` | TINYINT UNSIGNED | No | FK → genero.id_genero | 3 | Género posible (3 = macho y hembra, el caso más común) |
| `es_legendario` | BOOLEAN | No |  | FALSE | 1 = Pokémon legendario |
| `es_mitico` | BOOLEAN | No |  | FALSE | 1 = Pokémon mítico (singular) |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_especie` | PRIMARY KEY | (numero_nacional) |
| `uq_especie_nombre` | UNIQUE | (nombre) |
| `uq_especie_nombre_japones` | UNIQUE | (nombre_japones) |
| `fk_especie_region` | FOREIGN KEY | (id_region) → region (id_region); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `fk_especie_genero` | FOREIGN KEY | (id_genero) → genero (id_genero); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `ck_especie_numero` | CHECK | numero_nacional > 0 |
| `ck_especie_textos` | CHECK | TRIM(nombre) <> '' AND TRIM(categoria) <> '' AND TRIM(descripcion) <> '' AND (nombre_japones IS NULL OR TRIM(nombre_japones) <> '') AND (nombre_romaji IS NULL OR TRIM(nombre_romaji) <> '') |
| `ck_especie_booleanos` | CHECK | es_legendario IN (0, 1) AND es_mitico IN (0, 1) |
| `ck_especie_rareza` | CHECK | NOT (es_legendario AND es_mitico) |

## `numero_regional`

Número regional de cada especie en cada Pokédex regional (N:M especie-región).

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_pokedex` | TINYINT UNSIGNED | No | PK, FK → pokedex_regional.id_pokedex |  | Pokédex regional |
| `numero_nacional` | SMALLINT UNSIGNED | No | PK, FK → especie.numero_nacional |  | Especie |
| `numero_regional` | SMALLINT UNSIGNED | No | UK (compuesta) |  | Número de la especie dentro de esa Pokédex regional |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_numero_regional` | PRIMARY KEY | (id_pokedex, numero_nacional) |
| `uq_numero_regional_numero` | UNIQUE | (id_pokedex, numero_regional) |
| `fk_numero_regional_pokedex` | FOREIGN KEY | (id_pokedex) → pokedex_regional (id_pokedex); ON UPDATE CASCADE, ON DELETE CASCADE |
| `fk_numero_regional_especie` | FOREIGN KEY | (numero_nacional) → especie (numero_nacional); ON UPDATE CASCADE, ON DELETE CASCADE |

**Índices:** `ix_numero_regional_por_especie` (numero_nacional, id_pokedex).

## `metodo_evolucion`

Catálogo de formas de evolucionar.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_metodo_evolucion` | TINYINT UNSIGNED | No | PK |  | Identificador del método |
| `nombre` | VARCHAR(60) | No | UK |  | Subir de nivel, Usar un objeto, Intercambio… |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_metodo_evolucion` | PRIMARY KEY | (id_metodo_evolucion) |
| `uq_metodo_evolucion_nombre` | UNIQUE | (nombre) |
| `ck_metodo_evolucion_nombre` | CHECK | TRIM(nombre) <> '' |

## `objeto`

Objetos que se usan o se llevan equipados para evolucionar.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_objeto` | SMALLINT UNSIGNED | No | PK |  | Identificador del objeto |
| `nombre` | VARCHAR(40) | No | UK |  | Nombre del objeto: Piedra Fuego, Revestimiento Metálico… |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_objeto` | PRIMARY KEY | (id_objeto) |
| `uq_objeto_nombre` | UNIQUE | (nombre) |
| `ck_objeto_nombre` | CHECK | TRIM(nombre) <> '' |

## `evolucion`

Evoluciones: qué especie evoluciona de cuál, y cómo.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `numero_evolucion` | SMALLINT UNSIGNED | No | PK, FK → especie.numero_nacional |  | Especie que resulta de la evolución |
| `numero_preevolucion` | SMALLINT UNSIGNED | No | FK → especie.numero_nacional |  | Especie de la que evoluciona |
| `id_metodo_evolucion` | TINYINT UNSIGNED | No | FK → metodo_evolucion.id_metodo_evolucion | 1 | Cómo evoluciona (1 = subir de nivel) |
| `nivel_minimo` | TINYINT UNSIGNED | Sí |  |  | Nivel mínimo (NULL = no depende del nivel) |
| `id_objeto` | SMALLINT UNSIGNED | Sí | FK → objeto.id_objeto |  | Objeto que se usa o se lleva equipado (NULL = ninguno) |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_evolucion` | PRIMARY KEY | (numero_evolucion) |
| `fk_evolucion_evolucion` | FOREIGN KEY | (numero_evolucion) → especie (numero_nacional); ON UPDATE CASCADE, ON DELETE CASCADE |
| `fk_evolucion_preevolucion` | FOREIGN KEY | (numero_preevolucion) → especie (numero_nacional); ON UPDATE CASCADE, ON DELETE CASCADE |
| `fk_evolucion_metodo` | FOREIGN KEY | (id_metodo_evolucion) → metodo_evolucion (id_metodo_evolucion); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `fk_evolucion_objeto` | FOREIGN KEY | (id_objeto) → objeto (id_objeto); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `ck_evolucion_nivel` | CHECK | nivel_minimo IS NULL OR nivel_minimo BETWEEN 1 AND 100 |

**Índices:** `ix_evolucion_por_preevolucion` (numero_preevolucion).

## `pokemon`

Variantes de cada especie con medidas y estadísticas propias.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_pokemon` | SMALLINT UNSIGNED | No | PK |  | Identificador del pokémon |
| `numero_nacional` | SMALLINT UNSIGNED | No | FK → especie.numero_nacional |  | Especie a la que pertenece |
| `es_principal` | BOOLEAN | No |  |  | 1 = variante normal de la especie |
| `altura_m` | DECIMAL(4,1) | No |  |  | Altura en metros |
| `peso_kg` | DECIMAL(5,1) | Sí |  |  | Peso en kilogramos (NULL = desconocido) |
| `ps_base` | TINYINT UNSIGNED | No |  |  | Estadística base: Puntos de Salud |
| `ataque_base` | TINYINT UNSIGNED | No |  |  | Estadística base: Ataque |
| `defensa_base` | TINYINT UNSIGNED | No |  |  | Estadística base: Defensa |
| `ataque_especial_base` | TINYINT UNSIGNED | No |  |  | Estadística base: Ataque Especial |
| `defensa_especial_base` | TINYINT UNSIGNED | No |  |  | Estadística base: Defensa Especial |
| `velocidad_base` | TINYINT UNSIGNED | No |  |  | Estadística base: Velocidad |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_pokemon` | PRIMARY KEY | (id_pokemon) |
| `uq_pokemon_un_principal` | UNIQUE | (numero_nacional, expresión: CASE WHEN es_principal = 1 THEN 1 END) |
| `fk_pokemon_especie` | FOREIGN KEY | (numero_nacional) → especie (numero_nacional); ON UPDATE CASCADE, ON DELETE CASCADE |
| `ck_pokemon_principal` | CHECK | es_principal IN (0, 1) |
| `ck_pokemon_medidas` | CHECK | altura_m > 0 AND (peso_kg IS NULL OR peso_kg > 0) |
| `ck_pokemon_stats` | CHECK | ps_base > 0 AND ataque_base > 0 AND defensa_base > 0 AND ataque_especial_base > 0 AND defensa_especial_base > 0 AND velocidad_base > 0 |

## `categoria_forma`

Clasificación de las formas.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_categoria_forma` | TINYINT UNSIGNED | No | PK |  | Identificador de la categoría |
| `nombre` | VARCHAR(30) | No | UK |  | Forma base, Megaevolución, Gigamax, Forma regional, Forma alternativa |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_categoria_forma` | PRIMARY KEY | (id_categoria_forma) |
| `uq_categoria_forma_nombre` | UNIQUE | (nombre) |
| `ck_categoria_forma_nombre` | CHECK | TRIM(nombre) <> '' |

## `forma`

Formas (aspectos) de cada pokémon.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_forma` | SMALLINT UNSIGNED | No | PK |  | Identificador de la forma |
| `id_pokemon` | SMALLINT UNSIGNED | No | FK → pokemon.id_pokemon, UK (compuesta) |  | Pokémon al que pertenece |
| `nombre` | VARCHAR(60) | No | UK (compuesta) |  | Nombre de la forma: "Mega-Charizard X", "Forma de Alola"… |
| `id_categoria_forma` | TINYINT UNSIGNED | No | FK → categoria_forma.id_categoria_forma |  | Categoría de la forma |
| `es_principal` | BOOLEAN | No |  |  | 1 = forma por defecto del pokémon |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_forma` | PRIMARY KEY | (id_forma) |
| `uq_forma_nombre` | UNIQUE | (id_pokemon, nombre) |
| `uq_forma_una_principal` | UNIQUE | (id_pokemon, expresión: CASE WHEN es_principal = 1 THEN 1 END) |
| `fk_forma_pokemon` | FOREIGN KEY | (id_pokemon) → pokemon (id_pokemon); ON UPDATE CASCADE, ON DELETE CASCADE |
| `fk_forma_categoria` | FOREIGN KEY | (id_categoria_forma) → categoria_forma (id_categoria_forma); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `ck_forma_nombre` | CHECK | TRIM(nombre) <> '' |
| `ck_forma_principal` | CHECK | es_principal IN (0, 1) |

## `forma_tipo`

Tipos de cada forma (relación N:M entre forma y tipo).

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_forma` | SMALLINT UNSIGNED | No | PK, FK → forma.id_forma |  | Forma |
| `posicion` | TINYINT UNSIGNED | No | PK | 1 | 1 = tipo primario, 2 = tipo secundario |
| `id_tipo` | TINYINT UNSIGNED | No | FK → tipo.id_tipo, UK (compuesta) |  | Tipo |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_forma_tipo` | PRIMARY KEY | (id_forma, posicion) |
| `uq_forma_tipo_tipo` | UNIQUE | (id_forma, id_tipo) |
| `fk_forma_tipo_forma` | FOREIGN KEY | (id_forma) → forma (id_forma); ON UPDATE CASCADE, ON DELETE CASCADE |
| `fk_forma_tipo_tipo` | FOREIGN KEY | (id_tipo) → tipo (id_tipo); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `ck_forma_tipo_posicion` | CHECK | posicion IN (1, 2) |

**Índices:** `ix_forma_tipo_por_tipo` (id_tipo, id_forma).

## `imagen`

Imágenes de cada forma: normal y variocolor.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_forma` | SMALLINT UNSIGNED | No | PK, FK → forma.id_forma |  | Forma que muestra la imagen |
| `es_variocolor` | BOOLEAN | No | PK | FALSE | 0 = color normal, 1 = variocolor (shiny) |
| `ruta` | VARCHAR(120) | No |  |  | Ruta del archivo PNG dentro de la carpeta public/ |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_imagen` | PRIMARY KEY | (id_forma, es_variocolor) |
| `fk_imagen_forma` | FOREIGN KEY | (id_forma) → forma (id_forma); ON UPDATE CASCADE, ON DELETE CASCADE |
| `ck_imagen_variocolor` | CHECK | es_variocolor IN (0, 1) |
| `ck_imagen_ruta` | CHECK | ruta LIKE 'media/imagenes/%.png' |

## `voz`

Voces (gritos) de cada pokémon: actual y clásica.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_pokemon` | SMALLINT UNSIGNED | No | PK, FK → pokemon.id_pokemon |  | Pokémon al que pertenece el grito |
| `es_clasica` | BOOLEAN | No | PK | FALSE | 0 = voz actual, 1 = voz clásica de los primeros juegos |
| `ruta` | VARCHAR(120) | No |  |  | Ruta del archivo OGG dentro de la carpeta public/ |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_voz` | PRIMARY KEY | (id_pokemon, es_clasica) |
| `fk_voz_pokemon` | FOREIGN KEY | (id_pokemon) → pokemon (id_pokemon); ON UPDATE CASCADE, ON DELETE CASCADE |
| `ck_voz_clasica` | CHECK | es_clasica IN (0, 1) |
| `ck_voz_ruta` | CHECK | ruta LIKE 'media/voces/%.ogg' |

## `categoria_ataque`

Categorías de ataque.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_categoria_ataque` | TINYINT UNSIGNED | No | PK |  | Identificador de la categoría |
| `nombre` | VARCHAR(20) | No | UK |  | Estado, Físico o Especial |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_categoria_ataque` | PRIMARY KEY | (id_categoria_ataque) |
| `uq_categoria_ataque_nombre` | UNIQUE | (nombre) |
| `ck_categoria_ataque_nombre` | CHECK | TRIM(nombre) <> '' |

## `ataque`

Catálogo de ataques (movimientos).

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_ataque` | SMALLINT UNSIGNED | No | PK |  | Identificador del ataque |
| `nombre` | VARCHAR(40) | No | UK (compuesta) |  | Nombre del ataque |
| `id_tipo` | TINYINT UNSIGNED | No | FK → tipo.id_tipo |  | Tipo del ataque |
| `id_categoria_ataque` | TINYINT UNSIGNED | No | FK → categoria_ataque.id_categoria_ataque, UK (compuesta) |  | Estado, Físico o Especial |
| `potencia` | SMALLINT UNSIGNED | Sí |  |  | Potencia o poder (NULL = no hace daño directo o es variable) |
| `precision_pct` | TINYINT UNSIGNED | Sí |  |  | Precisión en % (NULL = nunca falla) |
| `pp` | TINYINT UNSIGNED | No |  |  | Puntos de Poder: veces que se puede usar |
| `id_generacion` | TINYINT UNSIGNED | No | FK → generacion.id_generacion |  | Generación en la que apareció el ataque |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_ataque` | PRIMARY KEY | (id_ataque) |
| `uq_ataque_nombre` | UNIQUE | (nombre, id_categoria_ataque) |
| `fk_ataque_tipo` | FOREIGN KEY | (id_tipo) → tipo (id_tipo); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `fk_ataque_categoria` | FOREIGN KEY | (id_categoria_ataque) → categoria_ataque (id_categoria_ataque); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `fk_ataque_generacion` | FOREIGN KEY | (id_generacion) → generacion (id_generacion); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `ck_ataque_nombre` | CHECK | TRIM(nombre) <> '' |
| `ck_ataque_potencia` | CHECK | potencia IS NULL OR potencia > 0 |
| `ck_ataque_precision` | CHECK | precision_pct IS NULL OR precision_pct BETWEEN 1 AND 100 |
| `ck_ataque_pp` | CHECK | pp > 0 |

**Índices:** `ix_ataque_por_tipo_y_potencia` (id_tipo, potencia).

## `pokemon_ataque`

Ataques que puede aprender cada pokémon.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_pokemon` | SMALLINT UNSIGNED | No | PK, FK → pokemon.id_pokemon |  | Pokémon |
| `id_ataque` | SMALLINT UNSIGNED | No | PK, FK → ataque.id_ataque |  | Ataque que puede aprender |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_pokemon_ataque` | PRIMARY KEY | (id_pokemon, id_ataque) |
| `fk_pokemon_ataque_pokemon` | FOREIGN KEY | (id_pokemon) → pokemon (id_pokemon); ON UPDATE CASCADE, ON DELETE CASCADE |
| `fk_pokemon_ataque_ataque` | FOREIGN KEY | (id_ataque) → ataque (id_ataque); ON UPDATE CASCADE, ON DELETE CASCADE |

**Índices:** `ix_pokemon_ataque_por_ataque` (id_ataque, id_pokemon).

## `habilidad`

Catálogo de habilidades.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_habilidad` | SMALLINT UNSIGNED | No | PK |  | Identificador de la habilidad |
| `nombre` | VARCHAR(40) | No | UK |  | Nombre de la habilidad: Espesura, Mar Llamas… |
| `descripcion` | VARCHAR(200) | Sí |  |  | Efecto en combate (NULL = sin descripción registrada) |
| `id_generacion` | TINYINT UNSIGNED | No | FK → generacion.id_generacion |  | Generación en la que apareció la habilidad |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_habilidad` | PRIMARY KEY | (id_habilidad) |
| `uq_habilidad_nombre` | UNIQUE | (nombre) |
| `fk_habilidad_generacion` | FOREIGN KEY | (id_generacion) → generacion (id_generacion); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `ck_habilidad_textos` | CHECK | TRIM(nombre) <> '' AND (descripcion IS NULL OR TRIM(descripcion) <> '') |

## `pokemon_habilidad`

Habilidades de cada pokémon (relación N:M entre pokémon y habilidad).

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_pokemon` | SMALLINT UNSIGNED | No | PK, FK → pokemon.id_pokemon |  | Pokémon |
| `id_habilidad` | SMALLINT UNSIGNED | No | PK, FK → habilidad.id_habilidad |  | Habilidad que puede tener |
| `es_oculta` | BOOLEAN | No |  | FALSE | 1 = habilidad oculta |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_pokemon_habilidad` | PRIMARY KEY | (id_pokemon, id_habilidad) |
| `uq_pokemon_habilidad_una_oculta` | UNIQUE | (id_pokemon, expresión: CASE WHEN es_oculta = 1 THEN 1 END) |
| `fk_pokemon_habilidad_pokemon` | FOREIGN KEY | (id_pokemon) → pokemon (id_pokemon); ON UPDATE CASCADE, ON DELETE CASCADE |
| `fk_pokemon_habilidad_habilidad` | FOREIGN KEY | (id_habilidad) → habilidad (id_habilidad); ON UPDATE CASCADE, ON DELETE RESTRICT |
| `ck_pokemon_habilidad_oculta` | CHECK | es_oculta IN (0, 1) |

**Índices:** `ix_pokemon_habilidad_por_habilidad` (id_habilidad, id_pokemon).

## `auditoria`

Registro de cambios hecho por los triggers: quién, cuándo y qué.

| Columna | Tipo de dato | ¿Nulo? | Clave | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id_auditoria` | INT UNSIGNED AUTO_INCREMENT | No | PK |  | Número consecutivo del registro |
| `fecha` | DATETIME | No |  | CURRENT_TIMESTAMP | Cuándo ocurrió el cambio |
| `usuario_bd` | VARCHAR(100) | No |  | (USER()) | Usuario de MySQL que hizo el cambio (usuario@equipo) |
| `responsable` | VARCHAR(60) | Sí |  |  | Nombre que escribió quien hizo el cambio en la aplicación |
| `accion` | VARCHAR(10) | No |  |  | INSERT, UPDATE o DELETE |
| `tabla` | VARCHAR(30) | No |  |  | Tabla afectada |
| `id_registro` | VARCHAR(20) | No |  |  | Clave del registro afectado |
| `descripcion` | VARCHAR(600) | No |  |  | Qué se creó, cambió o borró |

**Restricciones:**

| Nombre | Clase | Detalle |
| --- | --- | --- |
| `pk_auditoria` | PRIMARY KEY | (id_auditoria) |
| `ck_auditoria_accion` | CHECK | accion IN ('INSERT', 'UPDATE', 'DELETE') |
| `ck_auditoria_textos` | CHECK | TRIM(usuario_bd) <> '' AND TRIM(tabla) <> '' AND TRIM(id_registro) <> '' AND TRIM(descripcion) <> '' AND (responsable IS NULL OR TRIM(responsable) <> '') |

**Índices:** `ix_auditoria_fecha` (fecha), `ix_auditoria_registro` (tabla, id_registro).

## Vistas, funciones, procedimientos y triggers

Definidos en `sql/03_vistas_y_rutinas.sql`.

| Objeto | Clase | Qué hace | Dónde se usa |
| --- | --- | --- | --- |
| `v_forma` | Vista | Una fila por forma con su pokémon, especie, categoría, tipos e imágenes. | Ficha (formas), páginas Formas y Ataque. |
| `v_pokedex_nacional` | Vista | Una fila por especie con región, generación, género, tipos, medidas e imagen de su forma principal. | Ficha de un Pokémon (consulta 13). |
| `v_especie_region` | Vista | En qué regiones aparece cada especie (relación N:M Pokémon–región), deducido de numero_regional. | Página Regiones. |
| `v_evolucion` | Vista | Cada evolución con los nombres de las especies y el método en texto. | Pestaña Evolución (consulta 11). |
| `v_control_de_integridad` | Vista | Cuenta las filas que incumplen 11 reglas que SQL no puede declarar. Todas deben dar 0. | Página Acerca, consulta C1, instalador. |
| `fn_cantidad_ataques` | Función | Cuántos ataques puede aprender un pokémon. | Filtro "Más ataques que el promedio" (consulta 06). |
| `fn_etapa_evolutiva` | Función | Etapa de una especie en su cadena (1, 2 o 3), subiendo por sus preevoluciones. | Ficha, dato "Etapa" (consultas 07 y 14). |
| `sp_crear_pokemon` | Procedimiento | Crea una especie con su pokémon, forma, tipos, habilidades, ataques, Pokédex regionales y evolución. START TRANSACTION … COMMIT; ante cualquier error, ROLLBACK. | Botón "Nuevo Pokémon". |
| `sp_editar_pokemon` | Procedimiento | Cambia todo lo anterior en una sola transacción (COMMIT o ROLLBACK). | Botón "Editar". |
| `sp_eliminar_pokemon` | Procedimiento | Borra la especie y, en cascada, todo lo que depende de ella, en una transacción. | Botón "Eliminar", después de la alerta. |
| `trg_especie_antes_borrar` | Trigger (BEFORE DELETE) | Guarda en auditoria quién, cuándo y qué se borró, con la cuenta de filas que se llevó la cascada. | Cada borrado, desde la aplicación o desde Workbench. |
| `trg_especie_despues_insertar, trg_especie_despues_actualizar` | Triggers (AFTER INSERT / UPDATE) | Registran las especies creadas y qué columnas cambiaron. | Crear y editar. |
| `trg_pokemon_despues_actualizar, trg_pokemon_antes_borrar` | Triggers (AFTER UPDATE / BEFORE DELETE) | Registran cambios de estadísticas y borrados directos de una variante. | Editar; borrado de una megaevolución en Workbench. |
| `trg_ataque_antes_borrar` | Trigger (BEFORE DELETE) | Registra el borrado de un ataque y cuántos pokémon lo aprendían. | Mantenimiento del catálogo. |
| `trg_evolucion_antes_insertar, trg_evolucion_antes_actualizar` | Triggers de alerta (BEFORE INSERT / UPDATE) | Rechazan con SIGNAL (error 1644) que una especie evolucione de sí misma o que se forme un ciclo. | Formulario de crear y editar (campo "Evoluciona de"). |
