# Modelos de datos

Tres diagramas de la misma base, de lo más abstracto a lo más concreto. Los tres se generan con `node docs/herramientas/png_diagramas.js`: el lógico y el físico se dibujan a partir de `sql/01_esquema.sql`, así que siempre coinciden con el script.

## 1. Modelo conceptual (MER)

![Modelo conceptual](modelo-conceptual.png)

Notación de Chen, sin pensar todavía en el motor: rectángulo = entidad (el atributo clave subrayado), rombo = relación, óvalo = atributo propio de una relación, doble rectángulo = entidad débil (la voz se identifica por su pokémon y la imagen por su forma). Las relaciones muchos a muchos todavía son rombos, no tablas.

| Relación | Entidades que une | Cardinalidad | Justificación |
| --- | --- | --- | --- |
| pertenece a | Pokédex regional – Región | 1:N | Cada Pokédex regional numera las especies de una sola región; una región puede tener varias (Kalos tiene cinco: Centro, Costa, Montaña y las dos de Luminalia). |
| es originaria de | Especie – Región | 1:N | Cada especie debutó en una región y una región aporta muchas especies (151 son de Kanto). |
| aparece en | Región – Generación | 1:N | Cada región aparece en una generación de juegos; una generación puede tener dos (Galar y Hisui son de la VIII). |
| tiene (género) | Especie – Género | 1:N | El género posible es un catálogo de cuatro valores (solo macho, solo hembra, macho y hembra, sin género); muchas especies comparten el mismo. |
| se registra en | Especie – Pokédex regional | N:M | Una especie aparece en varias Pokédex regionales y cada una registra muchas especies. El número regional depende de las dos (Pikachu es el 25 en Kanto y el 22 en Johto), así que es atributo de la relación. Es la relación N:M entre Pokémon y región que pide el enunciado: cada Pokédex regional pertenece a una región. |
| evoluciona de | Especie – Especie (con Método de evolución y Objeto) | 1:N (recursiva) | Cada especie evoluciona de una sola o de ninguna, y una puede tener varias evoluciones (Eevee tiene ocho). El método, el nivel mínimo y el objeto describen cómo ocurre esa evolución. |
| es variante de | Pokémon – Especie | 1:N | Una especie tiene una o varias variantes con estadísticas propias: Charizard tiene la normal, Mega-Charizard X, Mega-Charizard Y y Gigamax. Una sola es la principal. |
| es aspecto de | Forma – Pokémon | 1:N | Cada variante tiene uno o varios aspectos visuales: Unown tiene 28 formas, una por letra. |
| se clasifica en (forma) | Forma – Categoría de forma | 1:N | Cada forma es de una categoría (base, megaevolución, Gigamax, regional o alternativa). |
| es de tipo | Forma – Tipo | N:M | Una forma tiene uno o dos tipos y un tipo lo tienen muchas formas. La posición (1 o 2) es atributo de la relación: dice cuál es el tipo primario. Va por forma y no por especie porque las formas regionales cambian de tipo (Vulpix de Alola es de tipo Hielo). |
| muestra | Imagen – Forma | 1:N (entidad débil) | Cada forma tiene su imagen normal y su imagen variocolor. La imagen no existe sin su forma: es una entidad débil. |
| es el grito de | Voz – Pokémon | 1:N (entidad débil) | Cada pokémon tiene su voz actual y, a veces, la clásica de los primeros juegos. La voz no existe sin su pokémon. |
| aprende | Pokémon – Ataque | N:M | Un pokémon puede aprender muchos ataques y un ataque lo aprenden muchos pokémon. |
| es de (ataque) | Ataque – Tipo | 1:N | Cada ataque es de un tipo y un tipo tiene muchos ataques. |
| se clasifica en (ataque) | Ataque – Categoría de ataque | 1:N | Cada ataque es físico, especial o de estado. |
| aparece en (ataque) | Ataque – Generación | 1:N | Cada ataque apareció en una generación de juegos. |
| tiene (habilidad) | Pokémon – Habilidad | N:M | Un pokémon tiene una o dos habilidades normales y a veces una oculta; una habilidad la tienen muchos pokémon. "Es oculta" es atributo de la relación: Clorofila es oculta para Bulbasaur y normal para Oddish. |
| aparece en (habilidad) | Habilidad – Generación | 1:N | Cada habilidad apareció en una generación de juegos. |

## 2. Modelo lógico

![Modelo lógico](modelo-logico.png)

Las 22 tablas con sus atributos, claves primarias (PK) y foráneas (FK). Cada relación muchos a muchos del conceptual pasa a ser una tabla intermedia:

| Relación N:M del conceptual | Tabla intermedia | Atributo propio |
| --- | --- | --- |
| Especie se registra en Pokédex regional | `numero_regional` | El número regional |
| Forma es de tipo Tipo | `forma_tipo` | La posición (1 = primario, 2 = secundario) |
| Pokémon aprende Ataque | `pokemon_ataque` | Ninguno |
| Pokémon tiene Habilidad | `pokemon_habilidad` | Si es oculta |

La relación recursiva "evoluciona de" pasa a ser la tabla `evolucion`, con dos claves foráneas hacia `especie` (la especie que evoluciona y su preevolución) y otras dos hacia `metodo_evolucion` y `objeto`.

En el diagrama, las líneas van de la columna FK de la tabla hija a la clave de la tabla madre. La pata de gallo marca el lado "muchos" y el círculo, que puede no haber ninguna fila.

## 3. Modelo físico (MySQL 8.0)

![Modelo físico](modelo-fisico.png)

El lógico con los tipos reales de MySQL (`TINYINT UNSIGNED`, `SMALLINT UNSIGNED`, `VARCHAR(n)`, `DECIMAL(4,1)`, `BOOLEAN`, `DATETIME`), `NOT NULL`, `DEFAULT`, `AUTO_INCREMENT` y, al pie de cada tabla, sus claves únicas, reglas `CHECK` e índices con su nombre: 98 restricciones y 8 índices en total. El detalle de cada columna está en [diccionario-de-datos.md](diccionario-de-datos.md).

Los archivos `.svg` (vectoriales) se pueden ampliar sin perder nitidez; los `.png` están a doble resolución.

## Verlo en MySQL Workbench

Con la base instalada: menú **Database → Reverse Engineer**, elegir la conexión, marcar el esquema `pokedex` y terminar el asistente. Workbench dibuja el diagrama EER a partir de las tablas reales.
