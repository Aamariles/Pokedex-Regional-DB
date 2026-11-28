# Pokédex Nacional

Proyecto final de Bases de Datos, Universidad El Bosque. Es una Pokédex con todas las regiones (Kanto, Johto, Hoenn, Sinnoh, Teselia/Unova, Kalos, Alola, Galar, Hisui y Paldea). Guarda las 1.025 especies, sus 1.351 pokémon (megaevoluciones, Gigamax y formas regionales incluidas) y sus 1.578 formas en **MySQL 8**. Se consulta desde una **aplicación web adaptable al celular** que imita el dispositivo.

**La base de datos:**
- Normalizada (3FN y también Forma Normal de Boyce-Codd).
- 22 tablas, 98 restricciones con nombre (`PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `CHECK`), `NOT NULL` y `DEFAULT`, y 8 índices.
- 5 vistas, 2 funciones, 3 procedimientos almacenados con transacción (`COMMIT` y `ROLLBACK`) y 8 triggers, entre ellos el de auditoría de borrados.
- Cada regla está **probada**: 42 pruebas intentan romperlas y MySQL lo impide.

**Las consultas:**
- 12 consultas, una por cada técnica obligatoria de la sección 7 (JOIN, IN, ORDER BY, género, GROUP BY + HAVING, subconsulta, NOT EXISTS, LEFT JOIN, agregación, INTERSECT, CTE recursiva y RANK).
- Todas las usa la aplicación, y hay más de 50 adicionales.

**La aplicación:**
- Búsqueda, filtros por región (varias a la vez), tipo, género, ataque y evolución.
- Ficha de cada Pokémon con todos sus ataques, su género, sus habilidades y su cadena evolutiva.
- Crear, editar y eliminar, con alerta de confirmación antes de borrar.

Todos los datos salen de la base. No se consume **ninguna API**: las imágenes y voces son archivos y la base guarda su ruta.

## Puesta en marcha

Se necesita **MySQL Server 8.0.31 o superior** encendido y **Node.js 18 o superior** (probado con MySQL 8.0.46 y Node 24).

1. **`instalar.bat`** (doble clic):
   - Instala las dependencias y pide el usuario administrador de MySQL y su contraseña.
   - Valida los datos y ensaya toda la instalación en una base temporal, junto con las pruebas de integridad y el script de modificaciones.
   - Crea la base `pokedex`, deja las evidencias en `evidencias/` y verifica que todo funcione.
2. **`iniciar.bat`**. Enciende la página y la abre en `http://localhost:3000`.

**Reinstalar no pone en riesgo tu base actual.** El instalador crea primero la base temporal `pokedex_ensayo` con los mismos scripts. Solo si todo sale bien reemplaza la base `pokedex`; si algo falla, la que ya tenías queda intacta. Después de reinstalar, cierra la ventana de `iniciar.bat` y ábrela de nuevo.

**Otros archivos útiles:**
- **`descargar-multimedia.bat`**: retoma la descarga de imágenes y voces si se interrumpió.
- **`verificar.bat`**: repite la comprobación completa sin modificar nada.

**Credenciales y permisos:**
- La contraseña del administrador solo se usa durante la instalación y no se guarda.
- La página se conecta con el usuario `pokedex_app`, que solo tiene `SELECT` y `EXECUTE`. Lee las tablas y escribe únicamente a través de los procedimientos almacenados, que validan, usan transacción y dejan registro en la auditoría.


### Verla desde un celular

Con el computador y el celular en la **misma red Wi-Fi**, la ventana de `iniciar.bat` muestra una dirección como `http://192.168.1.20:3000`. Ábrela en el navegador del celular. La primera vez, Windows pregunta si permite a Node.js recibir conexiones: hay que aceptar en redes privadas.


## Probarla sin instalar nada (GitHub Codespaces)

Si no tienes MySQL ni Node.js, puedes ejecutar la Pokédex completa desde el navegador con GitHub Codespaces. Solo necesitas una cuenta de GitHub, que es gratuita.

1. En la página de este repositorio, pulsa el botón verde **Code**, abre la pestaña **Codespaces** y elige **Create codespace on main**.
2. Espera. La primera vez tarda varios minutos, porque se prepara MySQL, se instala la base de datos y se descargan las imágenes y voces. El avance se ve en la ventana de creación.
3. Al terminar, la página se abre sola en una pestaña del navegador. Si no se abre, entra a la pestaña **Puertos** (abajo, en el editor) y pulsa el ícono del globo que está junto al puerto **3000**.

Cada persona crea su propio Codespace con su propia base de datos, así que lo que hagas en la página no afecta a nadie más. El uso se descuenta de la cuota gratuita de tu cuenta de GitHub; cuando termines, puedes detener o eliminar el Codespace desde github.com/codespaces.

## Los scripts SQL (carpeta `sql/`)

Para crear la base a mano en MySQL Workbench, ejecuta los tres primeros en orden:

| Script | Contenido |
|---|---|
| `01_esquema.sql` | `CREATE DATABASE` y las 22 tablas con todas sus restricciones (22 claves primarias, 19 únicas, 25 foráneas y 32 `CHECK`), `NOT NULL`, `DEFAULT` e índices |
| `02_datos.sql` | Todos los `INSERT` en una sola transacción: primero los catálogos, luego especies, pokémon y ataques, al final las tablas intermedias. Archivo generado por el ETL |
| `03_vistas_y_rutinas.sql` | 5 vistas, 2 funciones, 3 procedimientos almacenados con transacción y 8 triggers (auditoría de altas, cambios y borrados, y alertas que rechazan evoluciones circulares) |

Los otros tres se usan con la base ya cargada:

| Script | Contenido |
|---|---|
| `04_consultas.sql` | Las 12 consultas de la sección 7 (01 a 12) y 4 opcionales (13 a 16), cada una con su pregunta, dónde se usa en la aplicación, técnica y justificación. Además: C1 a C8, integridad leída del catálogo de MySQL; E1 a E6 y P01 a P32, para practicar |
| `05_pruebas_de_integridad.sql` | 42 pruebas que intentan romper una regla cada una. MySQL debe rechazarlas |
| `06_modificaciones.sql` | Sección 8: 3 `UPDATE` y 2 `DELETE` con `WHERE`, 4 `ALTER TABLE`, transacciones con `ROLLBACK` y con `COMMIT`, respaldo antes de un `DROP TABLE` y alertas de borrado. Trabaja con un Pokémon de prueba y deshace cada `ALTER`, así que se puede repetir sin dañar la base |

## La base de datos

```
generacion ─< region ─< pokedex_regional ─< numero_regional >─ especie >─ genero
                  └──────────────────────────────────────────< especie ─< evolucion >─ metodo_evolucion, objeto
especie ─< pokemon ─< forma ─< forma_tipo >─ tipo           forma ─< imagen        categoria_forma ─< forma
pokemon ─< voz      pokemon ─< pokemon_ataque >─ ataque >─ tipo, categoria_ataque, generacion
pokemon ─< pokemon_habilidad >─ habilidad >─ generacion      auditoria (sin relaciones: la llenan los triggers)
```

| Tabla | Registros | Qué guarda |
|---|---:|---|
| `especie` | 1.025 | Entrada de la Pokédex Nacional: número, nombre latino y japonés, categoría, descripción, región de origen, género |
| `pokemon` | 1.351 | Cada variante con medidas y estadísticas propias (Charizard, Mega-Charizard X, Charizard Gigamax…) |
| `forma` | 1.578 | Cada aspecto visual de un pokémon (las 28 letras de Unown, los motivos de Vivillon…) |
| `forma_tipo` | 2.380 | Tipo primario y secundario de cada forma |
| `numero_regional` | 6.554 | Número de cada especie en cada Pokédex regional: la relación N:M entre Pokémon y región |
| `evolucion` | 484 | Qué especie evoluciona de cuál, con el método, el nivel y el objeto |
| `ataque` | 919 | Ataques con tipo, categoría, poder, precisión y PP |
| `pokemon_ataque` | 103.378 | Todos los ataques que cada pokémon puede aprender en cualquier juego |
| `habilidad` | 314 | Habilidades con su descripción |
| `pokemon_habilidad` | 2.956 | Habilidades de cada pokémon (normales y oculta) |
| `imagen`, `voz` | 3.156, 2.024 | Rutas de las imágenes (normal y variocolor) y de las voces |
| `auditoria` | — | Quién, cuándo y qué se creó, cambió o borró (la llenan los triggers) |
| `region`, `pokedex_regional`, `generacion`, `tipo`, `genero`, `categoria_forma`, `categoria_ataque`, `metodo_evolucion`, `objeto` | 10, 32, 9, 18, 4, 5, 3, 18, 39 | Catálogos |


## De dónde salen los datos

De archivos estáticos descargados de repositorios públicos de GitHub (detalle en `datos/fuente/ORIGEN.json`):

- **Datos**: 32 archivos CSV del repositorio `PokeAPI/pokeapi`, carpeta `data/v2/csv`, copiados en `datos/fuente/csv/`.
- **Imágenes**: ilustraciones PNG del repositorio `PokeAPI/sprites`.
- **Voces**: archivos OGG del repositorio `PokeAPI/cries`.

Se usan los archivos, no la API: ni la carga ni la página hacen llamadas a servicios web.

El proceso de carga (ETL) está en la carpeta `etl/`:

| Paso | Archivo | Qué hace |
|---|---|---|
| 1 | `1_generar_datos.js` | Lee los CSV, los transforma a nuestro modelo, los valida contra `sql/01_esquema.sql` y escribe `sql/02_datos.sql` |
| 2 | `2_crear_base.js` | Ejecuta en MySQL los scripts 01, 02 y 03 |
| 3 | `3_descargar_multimedia.js` | Descarga las imágenes y voces a `public/media/` |
| 4 | `4_verificar.js` | Comprueba el resultado contra MySQL: registros, estructura igual a la del script, reglas del modelo, permisos, índices, las consultas, las páginas y la multimedia |

`instalar.js` encadena los cuatro pasos y añade el ensayo en la base temporal y la ejecución de `06_modificaciones.sql`. En `etl/lib/` están las piezas comunes: `sql.js` divide los scripts (entiende `DELIMITER`), `esquema.js` lee el script de estructura, `validar.js` revisa los datos antes de cargarlos, `pruebas.js` ejecuta las pruebas de integridad y `evidencias.js` ejecuta el script 06 y guarda su resultado.

**Decisiones de limpieza tomadas en el paso 1** (están comentadas en `etl/lib/transformar.js`):

- **Idioma.** Los ataques y tipos se cargan en español de Latinoamérica ("Tacleada", "Insecto", "Pelea").
- **Género.** Sale de la proporción de hembras de cada especie: −1 es sin género, 0 solo macho, 8 solo hembra y el resto, macho y hembra.
- **Evoluciones.** Cuando una especie tiene varias maneras de evolucionar según el juego, se toma la original.
- **Textos que la fuente no trae en español, en `etl/complementos/`:**
  - Las categorías y descripciones de las especies 899 a 1025.
  - Las descripciones de 47 habilidades recientes.
  - Los nombres de los métodos de evolución.

  Son traducción propia; tres habilidades muy recientes conservan su nombre en inglés.
- **Exclusiones.** Se excluyen los 18 "ataques sombra" de los juegos derivados y la forma de Arceus de tipo "???".
- **Herencia de datos.** 48 variantes no traen lista de ataques y 9 megaevoluciones no traen habilidades: heredan las del pokémon principal de su especie. 44 formas se ven igual que su forma principal y comparten su imagen.

## Estructura del proyecto

```
sql/         scripts de la base de datos (estructura, datos, vistas y rutinas, consultas, pruebas, modificaciones)
etl/         proceso de carga: de los CSV a MySQL, descarga de multimedia, verificación
datos/       CSV originales y archivos generados
src/         aplicación: servidor.js (rutas), consultas.js (todo el SQL), vistas/ (HTML)
public/      hoja de estilos, script del navegador, tipografías, logo y multimedia descargada
```

## Si algo falla

- **"No se pudo conectar"** al instalar: el servicio de MySQL está apagado. Ábrelo en `services.msc` (suele llamarse `MySQL80`) y vuelve a ejecutar `instalar.bat`.
- **"El fallo ocurrió antes de tocar la base"**: algo no pasó el ensayo en la base temporal. La base `pokedex` que ya tenías sigue funcionando; el motivo está en la línea con ✖ de `instalacion.log`.
- **La página dice que la base no permitió el cambio** al crear o eliminar: la base se instaló con una versión anterior. Ejecuta `instalar.bat`.
- **Responde MariaDB y no MySQL**: en este equipo hay dos servidores. El instalador muestra qué hay en cada puerto; elige el de MySQL (a veces 3307).
- **La página abre pero no muestra imágenes**: falta la multimedia. Ejecuta `descargar-multimedia.bat`.
- **El celular no abre la dirección**: revisa que esté en la misma Wi-Fi y que el Firewall de Windows permita Node.js en redes privadas.
- **Las voces no suenan en un iPhone antiguo**: los audios son OGG y Safari los reproduce desde iOS 18.4.
- El instalador deja el detalle de lo que hizo en `instalacion.log`, y `verificar.bat` en `verificacion.log`.

## Créditos

Datos, imágenes y sonidos tomados de los repositorios públicos de PokéAPI. Pokémon y los nombres de sus personajes son marcas de Nintendo, Creatures Inc. y GAME FREAK inc. Proyecto académico sin ánimo de lucro.
