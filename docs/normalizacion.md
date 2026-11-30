# Normalización e integridad

Este documento explica por qué cada una de las 22 tablas de la base `pokedex` está en tercera forma normal (3FN), como pide el enunciado, y además en forma normal de Boyce-Codd (FNBC). Después explica cómo la base hace cumplir la integridad: claves, políticas de las claves foráneas, reglas `CHECK`, triggers y pruebas.

## Las formas normales en una frase

- **1FN**: cada celda guarda un solo valor (nada de listas como "Fuego, Volador") y cada tabla tiene clave primaria.
- **2FN**: está en 1FN y ningún atributo depende solo de una parte de una clave compuesta.
- **3FN**: está en 2FN y ningún atributo no clave depende de otro atributo no clave (no hay dependencias transitivas).
- **FNBC**: todo determinante de una dependencia funcional es clave candidata. Es un poco más exigente que la 3FN.

## Decisiones de diseño que llevan a la 3FN

1. **Especie, pokémon y forma son tres tablas.** La especie (Charizard, número 6) tiene nombre, categoría, descripción y región. Sus variantes (Mega-Charizard X, Gigamax…) tienen estadísticas y medidas propias, y cada variante puede tener varios aspectos (las 28 letras de Unown). Si todo estuviera en una tabla, la descripción de Charizard se repetiría en cada variante y en cada aspecto.
2. **Los tipos van por forma, en una tabla aparte.** Una forma tiene uno o dos tipos: guardarlos en una columna "Fuego/Volador" rompería la 1FN, y dos columnas tipo_1 y tipo_2 dejarían nulos y obligarían a buscar en dos columnas. Van por forma porque las formas regionales cambian de tipo.
3. **Los catálogos guardan los nombres una sola vez.** Región, generación, tipo, género, categorías, método de evolución, objeto y habilidad son tablas: las demás guardan solo su identificador. Así, cambiar el nombre de un tipo es cambiar una fila.
4. **El género es un catálogo, no texto libre.** La especie apunta a una de cuatro filas (solo macho, solo hembra, macho y hembra, sin género), como pide el enunciado.
5. **La relación "un Pokémon aparece en varias regiones" es `numero_regional`.** Relaciona especies con Pokédex regionales y guarda el número que la especie tiene en cada una; cada Pokédex regional pertenece a una región. No se guarda además una tabla especie–región: sería la misma información dos veces y las dos copias podrían dejar de coincidir. La vista `v_especie_region` la muestra ya resumida por región.
6. **La evolución es una relación de la especie consigo misma, en su propia tabla.** Una columna "evoluciona_de" dentro de especie quedaría vacía en la mayoría de las filas, y el método, el nivel y el objeto describen la evolución, no la especie.
7. **No se guardan datos calculables.** El total de estadísticas, la etapa evolutiva o la generación de una especie se calculan con SQL (columna calculada, función `fn_etapa_evolutiva`, JOIN con la región).

## Tabla por tabla

| Tabla | 1FN (valores atómicos) | 2FN (sin dependencias parciales) | 3FN (sin dependencias transitivas) |
| --- | --- | --- | --- |
| `generacion` | Dos columnas con un solo valor cada una. | Clave simple (id_generacion): no puede haber dependencias parciales. | El nombre depende solo de la clave. El nombre también es clave candidata (UNIQUE). |
| `region` | Valores atómicos; la generación es un solo identificador. | Clave simple. | Guarda id_generacion y no el nombre de la generación: ese nombre depende de la generación, no de la región. |
| `pokedex_regional` | Valores atómicos. | Clave simple. | Guarda id_region, no el nombre de la región. La descripción depende de la Pokédex. |
| `tipo` | Catálogo: identificador y nombre. | Clave simple. | Sin atributos que dependan de otro que no sea la clave. |
| `genero` | Catálogo: identificador, nombre y descripción. | Clave simple. | La descripción depende del género. El género deja de ser texto libre en la especie. |
| `especie` | Cada columna guarda un valor: los tipos, las regiones donde aparece y las evoluciones no son listas dentro de la fila, van en sus tablas. | Clave simple (numero_nacional). | Guarda id_region e id_genero, no sus nombres. La generación no se guarda: se obtiene por la región (si se guardara, id_region → id_generacion sería una dependencia transitiva). Nombre y nombre japonés son claves candidatas. |
| `numero_regional` | Un número por fila. | Clave (id_pokedex, numero_nacional): el número regional depende de las dos juntas, no de una sola (Pikachu: 25 en Kanto, 22 en Johto). | Único atributo no clave. (id_pokedex, numero_regional) es otra clave candidata. |
| `metodo_evolucion` | Catálogo. | Clave simple. | Sin dependencias transitivas. |
| `objeto` | Catálogo. | Clave simple. | Sin dependencias transitivas. |
| `evolucion` | Una evolución por fila; método, nivel y objeto son valores únicos. | Clave simple (numero_evolucion): cada especie evoluciona de una sola, así que todo depende de ella. | Guarda los identificadores del método y del objeto, no sus nombres. Nivel, método y objeto no se determinan entre sí. |
| `pokemon` | Cada estadística en su propia columna. | Clave simple. | Medidas y estadísticas dependen de la variante, no de la especie (Mega-Charizard X tiene otras); por eso no están en especie. El total no se guarda: se calcula. |
| `categoria_forma` | Catálogo. | Clave simple. | Sin dependencias transitivas. |
| `forma` | Valores atómicos. | Clave simple. | El nombre depende de la forma; la categoría es un identificador. (id_pokemon, nombre) es clave candidata. |
| `forma_tipo` | Un tipo por fila, nunca "Fuego/Volador" en una celda. | Clave (id_forma, posicion): el tipo depende de las dos. | Único atributo no clave. (id_forma, id_tipo) es otra clave candidata. |
| `imagen` | Una ruta por fila. | Clave (id_forma, es_variocolor): la ruta depende de las dos (cada forma tiene dos imágenes). | Único atributo no clave. |
| `voz` | Una ruta por fila. | Clave (id_pokemon, es_clasica): la ruta depende de las dos. | Único atributo no clave. |
| `categoria_ataque` | Catálogo. | Clave simple. | Sin dependencias transitivas. |
| `ataque` | Valores atómicos. | Clave simple. | Guarda id_tipo, id_categoria_ataque e id_generacion, no sus nombres. (nombre, id_categoria_ataque) es clave candidata: los Movimientos Z repiten nombre en versión física y especial. |
| `pokemon_ataque` | Una pareja por fila. | Toda la fila es clave (id_pokemon, id_ataque): no hay atributos que puedan depender de una parte. | No hay atributos no clave. |
| `habilidad` | Valores atómicos. | Clave simple. | La descripción depende de la habilidad; la generación es un identificador. |
| `pokemon_habilidad` | Una habilidad por fila. | Clave (id_pokemon, id_habilidad): es_oculta depende de la pareja, no de la habilidad sola (Clorofila es oculta para Bulbasaur y normal para Oddish). | Único atributo no clave. |
| `auditoria` | Cada registro guarda un cambio; la descripción es un texto informativo que no se consulta por partes. | Clave simple (id_auditoria). | Desnormalización justificada: guarda el nombre de la tabla y una copia en texto de lo borrado, sin claves foráneas, porque el registro tiene que sobrevivir a la fila borrada. |

## Forma normal de Boyce-Codd

En cada tabla, los únicos determinantes son sus claves candidatas. Las tablas con más de una clave candidata la tienen declarada como `UNIQUE`, así que MySQL también la hace cumplir:

| Tabla | Claves candidatas |
| --- | --- |
| `generacion` | (id_generacion), (nombre) |
| `region` | (id_region), (nombre) |
| `pokedex_regional` | (id_pokedex), (nombre) |
| `tipo` | (id_tipo), (nombre) |
| `genero` | (id_genero), (nombre) |
| `especie` | (numero_nacional), (nombre), (nombre_japones) |
| `numero_regional` | (id_pokedex, numero_nacional), (id_pokedex, numero_regional) |
| `metodo_evolucion` | (id_metodo_evolucion), (nombre) |
| `objeto` | (id_objeto), (nombre) |
| `categoria_forma` | (id_categoria_forma), (nombre) |
| `forma` | (id_forma), (id_pokemon, nombre) |
| `forma_tipo` | (id_forma, posicion), (id_forma, id_tipo) |
| `categoria_ataque` | (id_categoria_ataque), (nombre) |
| `ataque` | (id_ataque), (nombre, id_categoria_ataque) |
| `habilidad` | (id_habilidad), (nombre) |

Las demás tablas tienen una sola clave candidata (su clave primaria) y todos sus atributos dependen de ella.

**Desnormalización justificada: `auditoria`.** Guarda el nombre de la tabla afectada y una descripción en texto de lo que se creó, cambió o borró, sin claves foráneas. Es a propósito: el registro de un borrado tiene que sobrevivir a la fila borrada, y una clave foránea lo impediría (o lo borraría en cascada).

## Integridad referencial: políticas de las claves foráneas

| Política | Claves foráneas | Justificación |
| --- | --- | --- |
| ON UPDATE CASCADE | Las 25 claves foráneas | Si cambia un identificador (por ejemplo, el de un tipo), MySQL lo corrige en todas las filas que lo usan; nunca quedan filas apuntando a un número que ya no existe. La prueba 28 de sql/05_pruebas_de_integridad.sql lo demuestra. |
| ON DELETE CASCADE | numero_regional → pokedex_regional, numero_regional → especie, evolucion → especie, evolucion → especie, pokemon → especie, forma → pokemon, forma_tipo → forma, imagen → forma, voz → pokemon, pokemon_ataque → pokemon, pokemon_ataque → ataque, pokemon_habilidad → pokemon | La fila hija no tiene sentido sin su madre: si se borra una especie, sus pokémon, formas, tipos, imágenes, voces, ataques aprendidos, habilidades, números regionales y vínculos evolutivos se van con ella. Es lo que hace el botón Eliminar de la aplicación, después de la alerta. |
| ON DELETE RESTRICT | region → generacion, pokedex_regional → region, especie → region, especie → genero, evolucion → metodo_evolucion, evolucion → objeto, forma → categoria_forma, forma_tipo → tipo, ataque → tipo, ataque → categoria_ataque, ataque → generacion, habilidad → generacion, pokemon_habilidad → habilidad | La madre es un catálogo en uso: no se puede borrar una región, un tipo, un género, una habilidad o un objeto mientras haya filas que lo usen (error 1451). Borrarlo dejaría datos sin significado. |

MySQL no permite usar en un `CHECK` una columna que tenga una clave foránea con acción en cascada (`ON UPDATE CASCADE`), porque la cascada la aplica el motor sin pasar por los `CHECK`. Por eso la regla "una especie no evoluciona de sí misma" la vigila un trigger (`trg_evolucion_antes_insertar`), que además impide los ciclos.

## Restricciones de cada clase

- **22 claves primarias**, una por tabla.
- **19 claves únicas**: nombres que no se repiten (sin distinguir mayúsculas ni tildes, por la colación), claves candidatas compuestas y tres claves únicas con expresión que limitan a uno el pokémon principal de cada especie, la forma principal de cada pokémon y la habilidad oculta de cada pokémon.
- **25 claves foráneas**, con las políticas de arriba.
- **32 reglas `CHECK`**: booleanos que solo admiten 0 y 1; números con rango (estadísticas, medidas, poder, precisión, PP, nivel); textos que no pueden quedar en blanco; rutas de archivo dentro de su carpeta; una especie no puede ser legendaria y mítica a la vez; la auditoría solo admite INSERT, UPDATE y DELETE.
- **`NOT NULL`** en todo dato obligatorio y **`DEFAULT`** donde hay un valor natural: `es_legendario` y `es_mitico` en falso, el género "macho y hembra" (el más común), `es_oculta` en falso, la posición 1 (tipo primario), el método de evolución "subir de nivel", y en la auditoría la fecha (`CURRENT_TIMESTAMP`) y el usuario (`USER()`).

## Reglas que SQL no puede declarar

Algunas reglas dependen de que existan filas en otra tabla ("toda forma tiene al menos un tipo"). El estándar SQL tiene aserciones para eso, pero MySQL no. La vista `v_control_de_integridad` cuenta las filas que incumplen cada una de esas reglas; todas deben dar 0. La consultan el instalador, la verificación y la página "Acerca".

## Cómo se comprueba

- **Al instalar.** El instalador crea primero una base temporal, `pokedex_ensayo`, con los mismos scripts y le aplica `sql/05_pruebas_de_integridad.sql`: 42 pruebas que intentan romper una regla cada una (repetir una clave, dejar una fila sin madre, guardar un valor fuera de rango, una evolución circular, un procedimiento con datos inválidos…). Cada prueba pasa cuando MySQL rechaza la sentencia con el error esperado. También ejecuta `sql/06_modificaciones.sql`. Solo si todo sale bien reemplaza la base `pokedex`.
- **Después de instalar.** `verificar.bat` compara la base instalada con el script (cada restricción por su nombre, la acción de cada clave foránea), consulta la vista de control, comprueba que el usuario de la página no puede escribir en las tablas pero sí ejecutar los procedimientos, y con `EXPLAIN` que las búsquedas usan índices.
