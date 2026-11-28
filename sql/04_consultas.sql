-- ═══════════════════════════════════════════════════════════════════════════
--  POKÉDEX NACIONAL · Script 04 — CONSULTAS
--  Se pueden ejecutar aquí (Workbench) o desde la página web, sección "Consultas",
--  que lee este mismo archivo y las ejecuta en vivo.
--
--  Bloques:
--    01 a 12   Sección 7 del enunciado: una consulta por cada técnica obligatoria.
--              Cada una es la misma que ejecuta la aplicación, con valores de ejemplo
--              en lugar de los que elige el usuario.
--    13 a 16   Opcionales que suman: vista, CASE, subconsultas correlacionadas
--    C1 a C8   Integridad: las reglas, rutinas y triggers de la base, vistos desde MySQL
--    E1 a E6   Lo que pedía el tablero de la primera entrega
--    P01 a P32 Para practicar la sustentación
--
--  Formato: cada bloque empieza con "-- @seccion <título>" y cada consulta con
--  "-- @consulta <identificador>", seguida de su título y de su ficha:
--    @pregunta   qué pregunta responde
--    @usa        dónde se usa en la aplicación
--    @tecnica    técnica SQL
--    @justificacion  por qué esta consulta y esta técnica
--    @conceptos  palabras clave (las muestra la lista de la página)
--    @explicacion    cómo funciona
-- ═══════════════════════════════════════════════════════════════════════════
USE pokedex;

-- ───────────────────────────────────────────────────────────────────────────
-- @seccion Sección 7 del enunciado: las 12 técnicas
--   Una consulta por técnica. Todas las usa la aplicación.
-- ───────────────────────────────────────────────────────────────────────────

-- @consulta 01
-- @titulo Pokémon con sus tipos, su región y su género
-- @pregunta ¿Qué tipos, región de origen y género tiene cada especie de la Pokédex Nacional?
-- @usa Pokédex (pantalla principal): es la consulta del listado. Los filtros de las consultas 02, 04, 06, 07 y 10 se agregan a su WHERE.
-- @tecnica JOIN de 3 o más tablas (diez tablas: siete JOIN y tres LEFT JOIN)
-- @justificacion El modelo está normalizado: la región, el género, los tipos y la imagen viven en tablas distintas, así que para mostrar una fila completa hay que unirlas. El tipo secundario y la imagen llegan por LEFT JOIN porque no todas las especies los tienen.
-- @conceptos JOIN de diez tablas, LEFT JOIN, ORDER BY, LIMIT
-- @explicacion Se parte de la especie, se toma su pokémon principal y la forma principal de ese pokémon; forma_tipo y tipo entran dos veces, una por cada posición. LIMIT 30 es el tamaño de una página del listado.
SELECT e.numero_nacional, e.nombre, r.nombre AS region, gn.nombre AS genero,
       t1.nombre AS tipo_primario, t2.nombre AS tipo_secundario, i.ruta AS imagen
FROM especie e
JOIN region r            ON r.id_region = e.id_region
JOIN genero gn           ON gn.id_genero = e.id_genero
JOIN pokemon p           ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
JOIN forma f             ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
JOIN forma_tipo ft1      ON ft1.id_forma = f.id_forma AND ft1.posicion = 1
JOIN tipo t1             ON t1.id_tipo = ft1.id_tipo
LEFT JOIN forma_tipo ft2 ON ft2.id_forma = f.id_forma AND ft2.posicion = 2
LEFT JOIN tipo t2        ON t2.id_tipo = ft2.id_tipo
LEFT JOIN imagen i       ON i.id_forma = f.id_forma AND i.es_variocolor = 0
ORDER BY e.numero_nacional
LIMIT 30;

-- @consulta 02
-- @titulo Pokémon de las regiones elegidas por el usuario
-- @pregunta ¿Qué especies aparecen en Kanto, Kalos o Paldea, y en cuáles de ellas aparece cada una?
-- @usa Pokédex: filtro «Regiones», al marcar una o varias regiones con la opción «en cualquiera».
-- @tecnica Filtro con IN sobre varias regiones
-- @justificacion El usuario marca un número variable de regiones; IN (…) recibe esa lista completa en una sola condición, sin encadenar OR. La región sale de numero_regional → pokedex_regional, que es la relación N:M entre Pokémon y región.
-- @conceptos IN con lista de valores, JOIN, GROUP BY, GROUP_CONCAT
-- @explicacion Cada especie aparece una vez por cada Pokédex regional que la registra; GROUP BY la deja en una sola fila y GROUP_CONCAT junta los nombres de las regiones elegidas donde aparece.
SELECT e.numero_nacional, e.nombre,
       GROUP_CONCAT(DISTINCT r.nombre ORDER BY r.id_region SEPARATOR ', ') AS aparece_en
FROM especie e
JOIN numero_regional nr  ON nr.numero_nacional = e.numero_nacional
JOIN pokedex_regional pr ON pr.id_pokedex = nr.id_pokedex
JOIN region r            ON r.id_region = pr.id_region
WHERE r.id_region IN (1, 6, 10)
GROUP BY e.numero_nacional, e.nombre
ORDER BY e.numero_nacional;

-- @consulta 03
-- @titulo Todos los ataques de un Pokémon, del más fuerte al más débil
-- @pregunta ¿Qué ataques puede aprender Charizard, ordenados por su poder?
-- @usa Ficha de un Pokémon: pestaña «Ataques».
-- @tecnica JOIN + ORDER BY
-- @justificacion pokemon_ataque es la tabla intermedia de la relación N:M; los JOIN traen nombre, tipo y categoría. ORDER BY pone primero los más poderosos; «potencia IS NULL» manda al final los ataques sin poder (los de estado), que si no saldrían primero.
-- @conceptos JOIN de cuatro tablas, WHERE, ORDER BY con NULL al final
-- @explicacion En MySQL los NULL van primero en un orden ascendente y al final en uno descendente; la expresión «potencia IS NULL» vale 0 o 1 y fija ese orden de forma explícita.
SELECT a.nombre AS ataque, t.nombre AS tipo, ca.nombre AS categoria,
       a.potencia AS poder, a.precision_pct AS precision_porcentaje, a.pp
FROM pokemon_ataque pa
JOIN ataque a            ON a.id_ataque = pa.id_ataque
JOIN tipo t              ON t.id_tipo = a.id_tipo
JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque
WHERE pa.id_pokemon = 6
ORDER BY a.potencia IS NULL, a.potencia DESC, a.nombre;

-- @consulta 04
-- @titulo Pokémon según su género
-- @pregunta ¿Qué especies no tienen género?
-- @usa Pokédex: filtro «Género» (solo macho, solo hembra, macho y hembra, sin género).
-- @tecnica Filtro por género
-- @justificacion El género es un catálogo (tabla genero), no texto libre: el filtro compara la clave foránea id_genero, que no depende de cómo se escriba el nombre, y el JOIN trae el nombre para mostrarlo.
-- @conceptos JOIN con catálogo, WHERE sobre clave foránea
-- @explicacion El valor 4 es «Sin género». Con 1 salen las especies solo macho, con 2 las solo hembra y con 3 las que tienen los dos.
SELECT e.numero_nacional, e.nombre, gn.nombre AS genero, r.nombre AS region
FROM especie e
JOIN genero gn ON gn.id_genero = e.id_genero
JOIN region r  ON r.id_region = e.id_region
WHERE e.id_genero = 4
ORDER BY e.numero_nacional;

-- @consulta 05
-- @titulo Tipos con más de N Pokémon en una región
-- @pregunta ¿Qué tipos tienen más de 10 especies originarias de Kanto?
-- @usa Regiones: apartado «Tipos con más de N especies», con N elegible.
-- @tecnica GROUP BY + HAVING
-- @justificacion GROUP BY forma un grupo por región y tipo; HAVING filtra los grupos después de contarlos, cosa que WHERE no puede hacer porque se evalúa antes de agrupar.
-- @conceptos JOIN de seis tablas, WHERE, GROUP BY, HAVING, COUNT
-- @explicacion WHERE deja las especies de Kanto antes de agrupar; cada especie cuenta una vez por cada uno de sus tipos (Bulbasaur suma en Planta y en Veneno).
SELECT r.nombre AS region, t.nombre AS tipo, COUNT(*) AS especies
FROM especie e
JOIN region r      ON r.id_region = e.id_region
JOIN pokemon p     ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
JOIN forma f       ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
JOIN forma_tipo ft ON ft.id_forma = f.id_forma
JOIN tipo t        ON t.id_tipo = ft.id_tipo
WHERE e.id_region = 1
GROUP BY r.id_region, r.nombre, t.id_tipo, t.nombre
HAVING COUNT(*) > 10
ORDER BY especies DESC, tipo;

-- @consulta 06
-- @titulo Pokémon con más ataques que el promedio
-- @pregunta ¿Qué especies pueden aprender más ataques que un pokémon promedio?
-- @usa Pokédex: filtro «Más ataques que el promedio».
-- @tecnica Subconsulta en WHERE
-- @justificacion El promedio no es un valor fijo: depende de todos los datos. Una subconsulta lo calcula en el momento y el WHERE compara cada pokémon contra él. La función fn_cantidad_ataques muestra el conteo de cada uno.
-- @conceptos Subconsulta en WHERE, subconsulta correlacionada, tabla derivada, AVG, función almacenada
-- @explicacion La primera subconsulta es correlacionada: cuenta los ataques del pokémon de la fila externa. La segunda promedia esos conteos para todos los pokémon (una tabla derivada cuenta por pokémon y AVG los promedia).
SELECT e.numero_nacional, e.nombre, fn_cantidad_ataques(p.id_pokemon) AS ataques
FROM especie e
JOIN pokemon p ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
WHERE (SELECT COUNT(*) FROM pokemon_ataque pa WHERE pa.id_pokemon = p.id_pokemon)
      > (SELECT AVG(conteo.ataques)
         FROM (SELECT COUNT(*) AS ataques FROM pokemon_ataque GROUP BY id_pokemon) AS conteo)
ORDER BY ataques DESC, e.numero_nacional;

-- @consulta 07
-- @titulo Pokémon que no tienen evolución
-- @pregunta ¿Qué especies ya no evolucionan en ninguna otra?
-- @usa Pokédex: filtro «Evolución» con la opción «No evoluciona». La opción «Puede evolucionar» usa EXISTS.
-- @tecnica NOT EXISTS
-- @justificacion La pregunta es por algo que NO existe en otra tabla. NOT EXISTS se detiene en la primera fila que encuentra, no repite especies como lo haría un JOIN y no tiene el problema de NOT IN con los NULL.
-- @conceptos NOT EXISTS, subconsulta correlacionada, función almacenada
-- @explicacion Para cada especie, la subconsulta busca una evolución que salga de ella. fn_etapa_evolutiva dice en qué etapa de su cadena está: 1 si no evoluciona de nadie.
SELECT e.numero_nacional, e.nombre, fn_etapa_evolutiva(e.numero_nacional) AS etapa
FROM especie e
WHERE NOT EXISTS (SELECT 1
                  FROM evolucion ev
                  WHERE ev.numero_preevolucion = e.numero_nacional)
ORDER BY e.numero_nacional;

-- @consulta 08
-- @titulo Tipos sin ninguna especie originaria de una región
-- @pregunta ¿Qué tipos no tiene ninguna de las especies originarias de Kanto?
-- @usa Regiones: apartado «Tipos que faltan».
-- @tecnica LEFT JOIN para hallar faltantes
-- @justificacion LEFT JOIN conserva los 18 tipos aunque no tengan pareja; los que quedan sin pareja tienen NULL al otro lado y son justamente los que faltan. Así se ve que Kanto no tiene especies originarias de tipo Siniestro.
-- @conceptos LEFT JOIN, IS NULL, tabla derivada, DISTINCT
-- @explicacion La tabla derivada «presentes» trae los tipos de las especies de Kanto. El LEFT JOIN la cruza con todos los tipos y el WHERE … IS NULL deja los que no aparecen.
SELECT t.id_tipo, t.nombre AS tipo_que_falta
FROM tipo t
LEFT JOIN (SELECT DISTINCT ft.id_tipo
           FROM especie e
           JOIN pokemon p     ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
           JOIN forma f       ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
           JOIN forma_tipo ft ON ft.id_forma = f.id_forma
           WHERE e.id_region = 1) AS presentes ON presentes.id_tipo = t.id_tipo
WHERE presentes.id_tipo IS NULL
ORDER BY t.id_tipo;

-- @consulta 09
-- @titulo Peso promedio y ataque de mayor poder por tipo
-- @pregunta Para cada tipo, ¿cuántos Pokémon hay, cuánto pesan en promedio y cuál es el mayor poder de sus ataques?
-- @usa Tipos: tabla de resumen de los 18 tipos.
-- @tecnica Funciones de agregación (COUNT, AVG, MAX)
-- @justificacion Cada columna resume muchas filas en un valor por tipo. Los ataques se agregan aparte, en una tabla derivada, porque si se unieran directamente con los Pokémon cada combinación se multiplicaría y el promedio de peso saldría mal.
-- @conceptos COUNT, AVG, MAX, ROUND, tabla derivada, GROUP BY
-- @explicacion El peso se promedia sobre el pokémon principal de cada especie; AVG ignora los pesos desconocidos (NULL). La tabla derivada «ataques» calcula por tipo cuántos ataques hay y su mayor poder.
SELECT t.nombre AS tipo,
       COUNT(*) AS pokemon,
       ROUND(AVG(p.peso_kg), 1) AS peso_promedio_kg,
       MAX(p.peso_kg) AS peso_maximo_kg,
       ataques.cantidad AS ataques_del_tipo,
       ataques.mayor_poder
FROM tipo t
JOIN forma_tipo ft ON ft.id_tipo = t.id_tipo
JOIN forma f       ON f.id_forma = ft.id_forma AND f.es_principal = 1
JOIN pokemon p     ON p.id_pokemon = f.id_pokemon AND p.es_principal = 1
JOIN (SELECT a.id_tipo, COUNT(*) AS cantidad, MAX(a.potencia) AS mayor_poder
      FROM ataque a
      GROUP BY a.id_tipo) AS ataques ON ataques.id_tipo = t.id_tipo
GROUP BY t.id_tipo, t.nombre, ataques.cantidad, ataques.mayor_poder
ORDER BY t.nombre;

-- @consulta 10
-- @titulo Pokémon que aparecen en dos regiones a la vez
-- @pregunta ¿Qué especies aparecen tanto en Kanto como en Johto?
-- @usa Pokédex: filtro «Regiones» con la opción «en todas a la vez».
-- @tecnica INTERSECT (MySQL 8.0.31 o superior)
-- @justificacion INTERSECT devuelve solo los números que están en los dos conjuntos: es exactamente «en una región y también en la otra». La aplicación encadena un SELECT por cada región marcada.
-- @conceptos INTERSECT, subconsulta con IN, JOIN
-- @explicacion Cada SELECT trae las especies registradas en alguna Pokédex regional de una región. INTERSECT deja los números que están en los dos conjuntos y la consulta externa trae sus nombres.
SELECT e.numero_nacional, e.nombre
FROM especie e
WHERE e.numero_nacional IN (
        SELECT nr.numero_nacional
        FROM numero_regional nr
        JOIN pokedex_regional pr ON pr.id_pokedex = nr.id_pokedex
        WHERE pr.id_region = 1
        INTERSECT
        SELECT nr.numero_nacional
        FROM numero_regional nr
        JOIN pokedex_regional pr ON pr.id_pokedex = nr.id_pokedex
        WHERE pr.id_region = 2)
ORDER BY e.numero_nacional;

-- @consulta 11
-- @titulo Cadena completa de evolución de un Pokémon
-- @pregunta ¿Cuál es la familia evolutiva completa de Vaporeon, desde la primera etapa?
-- @usa Ficha de un Pokémon: pestaña «Evolución».
-- @tecnica CTE recursiva (WITH RECURSIVE)
-- @justificacion Una cadena puede tener dos o tres etapas y ramas (Eevee tiene ocho evoluciones); un número fijo de JOIN no alcanza. La CTE recursiva repite el paso hasta que no hay más filas.
-- @conceptos WITH RECURSIVE, dos CTE encadenadas, UNION ALL, vista
-- @explicacion «ancestros» sube desde Vaporeon por sus preevoluciones hasta la primera etapa (Eevee); «cadena» baja desde ahí por todas las evoluciones y numera cada etapa. La vista v_evolucion trae el método en texto.
WITH RECURSIVE
ancestros (numero_nacional, nivel) AS (
  SELECT 134, 0
  UNION ALL
  SELECT ev.numero_preevolucion, a.nivel + 1
  FROM ancestros a
  JOIN evolucion ev ON ev.numero_evolucion = a.numero_nacional
),
cadena (numero_nacional, etapa) AS (
  SELECT a.numero_nacional, 1
  FROM ancestros a
  WHERE a.nivel = (SELECT MAX(x.nivel) FROM ancestros x)
  UNION ALL
  SELECT ev.numero_evolucion, c.etapa + 1
  FROM cadena c
  JOIN evolucion ev ON ev.numero_preevolucion = c.numero_nacional
)
SELECT c.etapa, c.numero_nacional, e.nombre, ve.preevolucion AS evoluciona_de, ve.como_evoluciona
FROM cadena c
JOIN especie e          ON e.numero_nacional = c.numero_nacional
LEFT JOIN v_evolucion ve ON ve.numero_evolucion = c.numero_nacional
ORDER BY c.etapa, c.numero_nacional;

-- @consulta 12
-- @titulo Ranking de ataques por poder dentro de cada tipo
-- @pregunta ¿Cuáles son los tres ataques más poderosos de cada tipo?
-- @usa Tipos: tabla «Los más poderosos de cada tipo» (y el ranking completo al elegir un tipo).
-- @tecnica Función de ventana (RANK)
-- @justificacion RANK() OVER (PARTITION BY tipo …) numera los ataques dentro de cada tipo sin colapsar las filas como lo haría GROUP BY. RANK da el mismo puesto a los empates, así que un tipo puede mostrar más de tres ataques.
-- @conceptos RANK, OVER, PARTITION BY, CTE, WHERE sobre el resultado de la ventana
-- @explicacion La ventana no se puede filtrar en el mismo SELECT que la calcula: la CTE «ranking» la calcula y la consulta externa deja los puestos 1 a 3.
WITH ranking AS (
  SELECT a.id_tipo, t.nombre AS tipo, a.nombre AS ataque, ca.nombre AS categoria, a.potencia AS poder,
         RANK() OVER (PARTITION BY a.id_tipo ORDER BY a.potencia DESC) AS puesto
  FROM ataque a
  JOIN tipo t              ON t.id_tipo = a.id_tipo
  JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque
  WHERE a.potencia IS NOT NULL
)
SELECT tipo, puesto, ataque, categoria, poder
FROM ranking
WHERE puesto <= 3
ORDER BY tipo, puesto, ataque, categoria;

-- ───────────────────────────────────────────────────────────────────────────
-- @seccion Opcionales que suman
--   Consulta sobre una vista, CASE y subconsultas correlacionadas. También las usa la aplicación.
-- ───────────────────────────────────────────────────────────────────────────

-- @consulta 13
-- @titulo Ficha de una especie desde la vista v_pokedex_nacional
-- @pregunta ¿Qué datos muestra la ficha de Charizard?
-- @usa Ficha de un Pokémon: cabecera y pestaña «Datos».
-- @tecnica Consulta sobre una vista
-- @justificacion La vista ya resuelve los JOIN de la especie con su región, generación, género, forma principal, tipos e imágenes; la aplicación la consulta como si fuera una tabla y no repite esa lógica en cada página.
-- @conceptos Vista, WHERE sobre clave
-- @explicacion v_pokedex_nacional devuelve una sola fila por especie porque la base garantiza un pokémon principal y una forma principal.
SELECT v.numero_nacional, v.nombre, v.nombre_japones, v.categoria, v.region, v.generacion, v.genero,
       v.tipo_1, v.tipo_2, v.altura_m, v.peso_kg, v.total_base
FROM v_pokedex_nacional v
WHERE v.numero_nacional = 6;

-- @consulta 14
-- @titulo Clase y etapa de cada especie, en palabras
-- @pregunta ¿Cada especie es común, legendaria o mítica, y en qué etapa de su evolución está?
-- @usa Ficha de un Pokémon: datos «Clase» y «Etapa».
-- @tecnica CASE
-- @justificacion CASE convierte valores guardados como números o banderas en texto legible, sin crear columnas que dependan de otras (una columna «clase» repetiría lo que ya dicen es_legendario y es_mitico).
-- @conceptos CASE, función almacenada
-- @explicacion El primer CASE revisa las dos banderas; el segundo traduce el número que devuelve fn_etapa_evolutiva.
SELECT e.numero_nacional, e.nombre,
       CASE WHEN e.es_legendario = 1 THEN 'Legendario'
            WHEN e.es_mitico = 1 THEN 'Mítico'
            ELSE 'Común' END AS clase,
       CASE fn_etapa_evolutiva(e.numero_nacional)
            WHEN 1 THEN 'Básico'
            WHEN 2 THEN 'Primera evolución'
            ELSE 'Segunda evolución' END AS etapa
FROM especie e
WHERE e.numero_nacional IN (1, 2, 3, 150, 151)
ORDER BY e.numero_nacional;

-- @consulta 15
-- @titulo El Pokémon más pesado de cada región
-- @pregunta ¿Qué especie originaria de cada región pesa más?
-- @usa Regiones: dato «El más pesado» de la región elegida.
-- @tecnica Subconsulta correlacionada
-- @justificacion La subconsulta calcula el peso máximo de la región de la fila externa (e.id_region): se evalúa una vez por región, y si dos especies empatan salen las dos.
-- @conceptos Subconsulta correlacionada, MAX, JOIN
-- @explicacion Celesteela y Cosmoem empatan en Alola con 999,9 kg, el máximo que cabe en la columna DECIMAL(5,1).
SELECT r.nombre AS region, e.nombre, p.peso_kg
FROM especie e
JOIN region r  ON r.id_region = e.id_region
JOIN pokemon p ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
WHERE p.peso_kg = (SELECT MAX(p2.peso_kg)
                   FROM especie e2
                   JOIN pokemon p2 ON p2.numero_nacional = e2.numero_nacional AND p2.es_principal = 1
                   WHERE e2.id_region = e.id_region)
ORDER BY r.id_region, e.nombre;

-- @consulta 16
-- @titulo Habilidades de un Pokémon
-- @pregunta ¿Qué habilidades puede tener Bulbasaur y cuál es la oculta?
-- @usa Ficha de un Pokémon: pestaña «Datos», apartado «Habilidades».
-- @tecnica JOIN sobre una relación N:M con atributo
-- @justificacion pokemon_habilidad une pokémon y habilidades y guarda si la habilidad es oculta; ORDER BY por ese atributo pone primero las normales.
-- @conceptos JOIN, CASE, ORDER BY
-- @explicacion es_oculta es un atributo de la relación, no de la habilidad: Clorofila es oculta para Bulbasaur y normal para Oddish.
SELECT h.nombre AS habilidad,
       CASE WHEN ph.es_oculta = 1 THEN 'Oculta' ELSE 'Normal' END AS clase,
       h.descripcion
FROM pokemon_habilidad ph
JOIN habilidad h ON h.id_habilidad = ph.id_habilidad
WHERE ph.id_pokemon = 1
ORDER BY ph.es_oculta, h.nombre;

-- ───────────────────────────────────────────────────────────────────────────
-- @seccion Integridad de la base
--   Las reglas de la base, consultadas en el propio MySQL.
-- ───────────────────────────────────────────────────────────────────────────

-- @consulta C1
-- @titulo Control de integridad: reglas que SQL no puede declarar
-- @conceptos Vista, CASE
-- @explicacion Una tabla no puede exigir que existan filas en otra ("toda forma tiene al menos un tipo"). La vista v_control_de_integridad cuenta las filas que incumplen cada una de esas reglas. Todas deben dar 0.
SELECT c.id_regla, c.regla, c.incumplimientos,
       CASE WHEN c.incumplimientos = 0 THEN 'Se cumple' ELSE 'NO SE CUMPLE' END AS estado
FROM v_control_de_integridad c
ORDER BY c.id_regla;

-- @consulta C2
-- @titulo Reglas declaradas en la base, por clase
-- @conceptos Catálogo information_schema, GROUP BY, COUNT
-- @explicacion MySQL guarda la descripción de cada base en information_schema, que se consulta con SELECT como cualquier tabla. Aquí se cuentan las restricciones de la base actual por clase.
SELECT tc.CONSTRAINT_TYPE AS clase_de_regla, COUNT(*) AS cantidad
FROM information_schema.TABLE_CONSTRAINTS tc
WHERE tc.CONSTRAINT_SCHEMA = DATABASE()
GROUP BY tc.CONSTRAINT_TYPE
ORDER BY cantidad DESC, clase_de_regla;

-- @consulta C3
-- @titulo Reglas de cada tabla
-- @conceptos Catálogo information_schema, GROUP BY, SUM con CASE
-- @explicacion Tabla cruzada sobre el catálogo: una fila por tabla y una columna por clase de restricción.
SELECT tc.TABLE_NAME AS tabla,
       SUM(CASE WHEN tc.CONSTRAINT_TYPE = 'PRIMARY KEY' THEN 1 ELSE 0 END) AS clave_primaria,
       SUM(CASE WHEN tc.CONSTRAINT_TYPE = 'UNIQUE' THEN 1 ELSE 0 END) AS claves_unicas,
       SUM(CASE WHEN tc.CONSTRAINT_TYPE = 'FOREIGN KEY' THEN 1 ELSE 0 END) AS claves_foraneas,
       SUM(CASE WHEN tc.CONSTRAINT_TYPE = 'CHECK' THEN 1 ELSE 0 END) AS reglas_check,
       COUNT(*) AS total
FROM information_schema.TABLE_CONSTRAINTS tc
WHERE tc.CONSTRAINT_SCHEMA = DATABASE()
GROUP BY tc.TABLE_NAME
ORDER BY total DESC, tabla;

-- @consulta C4
-- @titulo Claves foráneas y qué hacen al borrar o actualizar
-- @conceptos Catálogo information_schema, ORDER BY
-- @explicacion CASCADE propaga el cambio a las filas hijas: al borrar un pokémon se borran sus formas. RESTRICT lo impide: no se puede borrar un tipo que esté en uso.
SELECT rc.TABLE_NAME AS tabla_hija, rc.REFERENCED_TABLE_NAME AS tabla_padre,
       rc.CONSTRAINT_NAME AS clave_foranea,
       rc.UPDATE_RULE AS al_actualizar, rc.DELETE_RULE AS al_borrar
FROM information_schema.REFERENTIAL_CONSTRAINTS rc
WHERE rc.CONSTRAINT_SCHEMA = DATABASE()
ORDER BY rc.DELETE_RULE, rc.TABLE_NAME, rc.CONSTRAINT_NAME;

-- @consulta C5
-- @titulo Reglas CHECK con su condición
-- @conceptos Catálogo information_schema, WHERE, ORDER BY
-- @explicacion Cada restricción CHECK con la condición que MySQL evalúa antes de aceptar una fila. El nombre de la regla dice a qué tabla pertenece (ck_ataque_pp es de la tabla ataque). MySQL muestra la condición tal como la guarda, con sus propios paréntesis.
SELECT cc.CONSTRAINT_NAME AS regla, cc.CHECK_CLAUSE AS condicion
FROM information_schema.CHECK_CONSTRAINTS cc
WHERE cc.CONSTRAINT_SCHEMA = DATABASE()
ORDER BY cc.CONSTRAINT_NAME;

-- @consulta C6
-- @titulo Índices de cada tabla
-- @conceptos Catálogo information_schema, GROUP BY, GROUP_CONCAT, MAX
-- @explicacion Cada clave primaria, única o foránea se apoya en un índice. GROUP_CONCAT une las columnas de cada índice en su orden. Los dos índices únicos que impiden un segundo principal tienen, además de una columna, una expresión.
SELECT s.TABLE_NAME AS tabla, s.INDEX_NAME AS indice,
       CASE WHEN s.NON_UNIQUE = 0 THEN 'Sí' ELSE 'No' END AS unico,
       GROUP_CONCAT(s.COLUMN_NAME ORDER BY s.SEQ_IN_INDEX SEPARATOR ', ') AS columnas,
       MAX(s.EXPRESSION) AS expresion
FROM information_schema.STATISTICS s
WHERE s.TABLE_SCHEMA = DATABASE()
GROUP BY s.TABLE_NAME, s.INDEX_NAME, s.NON_UNIQUE
ORDER BY s.TABLE_NAME, s.NON_UNIQUE, s.INDEX_NAME;

-- @consulta C7
-- @titulo Procedimientos y funciones de la base
-- @conceptos Catálogo information_schema, ORDER BY
-- @explicacion Las rutinas guardadas en el servidor. SQL SECURITY DEFINER significa que se ejecutan con los permisos de quien las creó: así el usuario de la página, que solo puede leer las tablas, puede crear, editar y eliminar Pokémon solo a través de ellas.
SELECT r.ROUTINE_NAME AS rutina, r.ROUTINE_TYPE AS clase, r.SQL_DATA_ACCESS AS acceso_a_datos,
       r.SECURITY_TYPE AS seguridad, r.ROUTINE_COMMENT AS descripcion
FROM information_schema.ROUTINES r
WHERE r.ROUTINE_SCHEMA = DATABASE()
ORDER BY r.ROUTINE_TYPE, r.ROUTINE_NAME;

-- @consulta C8
-- @titulo Últimos cambios registrados por los triggers de auditoría
-- @conceptos Tabla de auditoría, ORDER BY, LIMIT
-- @explicacion Los triggers guardan quién (usuario de MySQL y nombre del responsable), cuándo y qué se creó, cambió o borró. El instalador deja los primeros registros al ejecutar sql/06_modificaciones.sql sobre un Pokémon de prueba.
SELECT a.id_auditoria, a.fecha, a.usuario_bd, a.responsable, a.accion, a.tabla, a.id_registro, a.descripcion
FROM auditoria a
ORDER BY a.id_auditoria DESC
LIMIT 20;

-- ───────────────────────────────────────────────────────────────────────────
-- @seccion Lo que pedía el tablero (primera entrega)
--   Tipos, nombres, número, ataques, región con subregiones, voces e imágenes.
-- ───────────────────────────────────────────────────────────────────────────

-- @consulta E1
-- @titulo La Pokédex Nacional completa
-- @conceptos JOIN de siete tablas, LEFT JOIN, ORDER BY
-- @explicacion Arma la Pokédex desde las tablas base, sin vistas: número, nombre latino y japonés, tipos, región y generación de las 1.025 especies. Las tablas forma_tipo y tipo entran dos veces, una por cada tipo; el secundario llega por LEFT JOIN porque no todas las especies lo tienen.
SELECT e.numero_nacional AS numero, e.nombre, e.nombre_japones,
       t1.nombre AS tipo_primario, t2.nombre AS tipo_secundario,
       r.nombre AS region, g.nombre AS generacion
FROM especie e
JOIN region r            ON r.id_region = e.id_region
JOIN generacion g        ON g.id_generacion = r.id_generacion
JOIN pokemon p           ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
JOIN forma f             ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
JOIN forma_tipo ft1      ON ft1.id_forma = f.id_forma AND ft1.posicion = 1
JOIN tipo t1             ON t1.id_tipo = ft1.id_tipo
LEFT JOIN forma_tipo ft2 ON ft2.id_forma = f.id_forma AND ft2.posicion = 2
LEFT JOIN tipo t2        ON t2.id_tipo = ft2.id_tipo
ORDER BY e.numero_nacional;

-- @consulta E2
-- @titulo Todo lo que se pide de una especie, en una fila
-- @conceptos Subconsultas correlacionadas en el SELECT, GROUP_CONCAT, COUNT
-- @explicacion Cada columna calculada es una subconsulta que usa la especie de la fila externa (e.numero_nacional). GROUP_CONCAT junta los tipos en un solo texto; las demás cuentan formas, ataques, Pokédex regionales, imágenes y voces.
SELECT e.numero_nacional AS numero, e.nombre, e.nombre_japones,
       (SELECT GROUP_CONCAT(t.nombre ORDER BY ft.posicion SEPARATOR ' / ')
        FROM pokemon p
        JOIN forma f       ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
        JOIN forma_tipo ft ON ft.id_forma = f.id_forma
        JOIN tipo t        ON t.id_tipo = ft.id_tipo
        WHERE p.numero_nacional = e.numero_nacional AND p.es_principal = 1) AS tipos,
       r.nombre AS region,
       (SELECT COUNT(*)
        FROM pokemon p
        JOIN forma f ON f.id_pokemon = p.id_pokemon
        WHERE p.numero_nacional = e.numero_nacional) AS formas,
       (SELECT COUNT(*)
        FROM pokemon p
        JOIN pokemon_ataque pa ON pa.id_pokemon = p.id_pokemon
        WHERE p.numero_nacional = e.numero_nacional AND p.es_principal = 1) AS ataques,
       (SELECT COUNT(*)
        FROM numero_regional nr
        WHERE nr.numero_nacional = e.numero_nacional) AS pokedex_regionales,
       (SELECT COUNT(*)
        FROM pokemon p
        JOIN forma f  ON f.id_pokemon = p.id_pokemon
        JOIN imagen i ON i.id_forma = f.id_forma
        WHERE p.numero_nacional = e.numero_nacional) AS imagenes,
       (SELECT COUNT(*)
        FROM pokemon p
        JOIN voz v ON v.id_pokemon = p.id_pokemon
        WHERE p.numero_nacional = e.numero_nacional) AS voces
FROM especie e
JOIN region r ON r.id_region = e.id_region
WHERE e.nombre IN ('Pikachu', 'Charizard', 'Eevee', 'Meowth', 'Mewtwo')
ORDER BY e.numero_nacional;

-- @consulta E3
-- @titulo Todos los ataques que puede aprender Charizard
-- @conceptos JOIN de seis tablas por una relación N:M, WHERE, ORDER BY
-- @explicacion pokemon_ataque es el puente entre pokémon y ataques. Se parte de la especie, se toma su pokémon principal y se cruza al catálogo de ataques, que trae el tipo y la clase desde sus propias tablas.
SELECT a.nombre AS ataque, t.nombre AS tipo, ca.nombre AS clase,
       a.potencia, a.precision_pct, a.pp
FROM especie e
JOIN pokemon p           ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
JOIN pokemon_ataque pa   ON pa.id_pokemon = p.id_pokemon
JOIN ataque a            ON a.id_ataque = pa.id_ataque
JOIN tipo t              ON t.id_tipo = a.id_tipo
JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque
WHERE e.nombre = 'Charizard'
ORDER BY tipo, ataque, clase;

-- @consulta E4
-- @titulo Formas de Meowth con sus tipos y sus imágenes normal y variocolor
-- @conceptos Vista, WHERE, ORDER BY
-- @explicacion La vista v_forma entrega cada forma ya armada. Meowth tiene forma base, dos formas regionales (Alola y Galar) y Gigamax; cada una con sus tipos, su imagen normal y su imagen variocolor.
SELECT vf.nombre_forma AS forma, vf.categoria_forma AS categoria,
       vf.tipo_1, vf.tipo_2, vf.imagen, vf.imagen_variocolor
FROM v_forma vf
WHERE vf.nombre_especie = 'Meowth'
ORDER BY vf.id_categoria_forma, vf.id_forma;

-- @consulta E5
-- @titulo Región, subregiones y número regional de Charizard
-- @conceptos JOIN de cuatro tablas, la misma tabla con dos papeles
-- @explicacion La tabla region entra dos veces con alias distintos: ro es la región de origen de la especie y r es la región de cada Pokédex regional (subregión) donde aparece, con el número que tiene en ella.
SELECT e.nombre AS especie, ro.nombre AS region_de_origen,
       r.nombre AS region, pr.nombre AS pokedex_regional, nr.numero_regional
FROM especie e
JOIN region ro           ON ro.id_region = e.id_region
JOIN numero_regional nr  ON nr.numero_nacional = e.numero_nacional
JOIN pokedex_regional pr ON pr.id_pokedex = nr.id_pokedex
JOIN region r            ON r.id_region = pr.id_region
WHERE e.nombre = 'Charizard'
ORDER BY r.id_region, pr.id_pokedex;

-- @consulta E6
-- @titulo Voces de Charizard y de sus variantes
-- @conceptos JOIN de cuatro tablas, CASE
-- @explicacion La voz pertenece al pokémon, no a la especie: la megaevolución y el Gigamax tienen grito propio. CASE convierte el valor booleano es_clasica en un texto.
SELECT f.nombre AS forma,
       CASE WHEN v.es_clasica = 1 THEN 'Clásica' ELSE 'Actual' END AS voz,
       v.ruta AS archivo
FROM especie e
JOIN pokemon p ON p.numero_nacional = e.numero_nacional
JOIN forma f   ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
JOIN voz v     ON v.id_pokemon = p.id_pokemon
WHERE e.nombre = 'Charizard'
ORDER BY p.id_pokemon, v.es_clasica;

-- ───────────────────────────────────────────────────────────────────────────
-- @seccion Para practicar: de lo sencillo a lo avanzado
--   Cada consulta muestra un concepto: de un SELECT sencillo a una función de ventana.
-- ───────────────────────────────────────────────────────────────────────────

-- @consulta P01
-- @titulo Legendarios y míticos de Kanto
-- @conceptos SELECT, FROM, WHERE, ORDER BY
-- @explicacion Consulta sobre una sola tabla: filtra con WHERE las especies de la región 1 (Kanto) que son legendarias o míticas.
SELECT e.numero_nacional, e.nombre, e.nombre_japones, e.categoria
FROM especie e
WHERE e.id_region = 1
  AND (e.es_legendario = 1 OR e.es_mitico = 1)
ORDER BY e.numero_nacional;

-- @consulta P02
-- @titulo Especie con su región y generación
-- @conceptos JOIN de tres tablas, LIKE
-- @explicacion La generación no se guarda en la especie: se llega a ella pasando por la región. Así se evita una dependencia transitiva.
SELECT e.numero_nacional, e.nombre, r.nombre AS region, g.nombre AS generacion
FROM especie e
JOIN region r     ON r.id_region = e.id_region
JOIN generacion g ON g.id_generacion = r.id_generacion
WHERE e.nombre LIKE 'Char%'
ORDER BY e.numero_nacional;

-- @consulta P03
-- @titulo Cuántas especies aporta cada región
-- @conceptos JOIN, GROUP BY, COUNT
-- @explicacion Agrupa las especies por su región de origen y las cuenta.
SELECT r.nombre AS region, g.nombre AS generacion, COUNT(*) AS especies
FROM especie e
JOIN region r     ON r.id_region = e.id_region
JOIN generacion g ON g.id_generacion = r.id_generacion
GROUP BY r.id_region, r.nombre, g.nombre
ORDER BY r.id_region;

-- @consulta P04
-- @titulo Tipos con más de 150 formas
-- @conceptos JOIN, GROUP BY, HAVING
-- @explicacion HAVING filtra los grupos después de agrupar: solo quedan los tipos que aparecen en más de 150 formas.
SELECT t.nombre AS tipo, COUNT(*) AS formas
FROM forma_tipo ft
JOIN tipo t ON t.id_tipo = ft.id_tipo
GROUP BY t.id_tipo, t.nombre
HAVING COUNT(*) > 150
ORDER BY formas DESC, tipo;

-- @consulta P05
-- @titulo Combinaciones de dos tipos más comunes
-- @conceptos JOIN de una tabla consigo misma, GROUP BY, HAVING
-- @explicacion forma_tipo se une consigo misma para emparejar el tipo primario (posición 1) con el secundario (posición 2) de cada forma.
SELECT t1.nombre AS tipo_primario, t2.nombre AS tipo_secundario, COUNT(*) AS formas
FROM forma_tipo a
JOIN forma_tipo b ON b.id_forma = a.id_forma AND a.posicion = 1 AND b.posicion = 2
JOIN tipo t1      ON t1.id_tipo = a.id_tipo
JOIN tipo t2      ON t2.id_tipo = b.id_tipo
GROUP BY t1.id_tipo, t1.nombre, t2.id_tipo, t2.nombre
HAVING COUNT(*) >= 10
ORDER BY formas DESC, tipo_primario, tipo_secundario;

-- @consulta P06
-- @titulo Los 10 pokémon con mayores estadísticas
-- @conceptos JOIN, columna calculada, ORDER BY, LIMIT
-- @explicacion Suma las seis estadísticas base de cada pokémon (megas y formas especiales incluidas) y se queda con los diez primeros.
SELECT e.nombre AS especie, f.nombre AS forma,
       p.ps_base + p.ataque_base + p.defensa_base
         + p.ataque_especial_base + p.defensa_especial_base + p.velocidad_base AS total
FROM pokemon p
JOIN especie e ON e.numero_nacional = p.numero_nacional
JOIN forma f   ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
ORDER BY total DESC, especie, forma
LIMIT 10;

-- @consulta P07
-- @titulo Tipos con ataque promedio superior a 80
-- @conceptos JOIN de cuatro tablas, WHERE, GROUP BY, AVG, MAX, HAVING
-- @explicacion WHERE filtra filas antes de agrupar (solo pokémon principales) y HAVING filtra grupos después (promedio mayor que 80).
SELECT t.nombre AS tipo,
       COUNT(*) AS pokemon,
       ROUND(AVG(p.ataque_base), 1) AS ataque_promedio,
       MAX(p.velocidad_base) AS velocidad_maxima
FROM pokemon p
JOIN forma f       ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
JOIN forma_tipo ft ON ft.id_forma = f.id_forma AND ft.posicion = 1
JOIN tipo t        ON t.id_tipo = ft.id_tipo
WHERE p.es_principal = 1
GROUP BY t.id_tipo, t.nombre
HAVING AVG(p.ataque_base) > 80
ORDER BY ataque_promedio DESC, tipo;

-- @consulta P08
-- @titulo Números regionales de Pikachu
-- @conceptos JOIN sobre una relación N:M con atributo
-- @explicacion numero_regional relaciona especies con Pokédex regionales y guarda el número que la especie tiene en cada una.
SELECT r.nombre AS region, pr.nombre AS pokedex_regional, nr.numero_regional
FROM numero_regional nr
JOIN pokedex_regional pr ON pr.id_pokedex = nr.id_pokedex
JOIN region r            ON r.id_region = pr.id_region
JOIN especie e           ON e.numero_nacional = nr.numero_nacional
WHERE e.nombre = 'Pikachu'
ORDER BY r.id_region, pr.id_pokedex;

-- @consulta P09
-- @titulo Regiones con varias Pokédex regionales
-- @conceptos JOIN, GROUP BY, COUNT(DISTINCT), HAVING
-- @explicacion Cuenta las subregiones de cada región y las especies distintas que registran entre todas; HAVING deja solo las regiones con más de una.
SELECT r.nombre AS region,
       COUNT(DISTINCT pr.id_pokedex) AS pokedex_regionales,
       COUNT(DISTINCT nr.numero_nacional) AS especies_distintas
FROM region r
JOIN pokedex_regional pr ON pr.id_region = r.id_region
JOIN numero_regional nr  ON nr.id_pokedex = pr.id_pokedex
GROUP BY r.id_region, r.nombre
HAVING COUNT(DISTINCT pr.id_pokedex) > 1
ORDER BY pokedex_regionales DESC, region;

-- @consulta P10
-- @titulo Pokémon que aprenden 150 ataques o más
-- @conceptos JOIN, GROUP BY, HAVING, ORDER BY
-- @explicacion Cuenta los ataques de cada pokémon en la tabla pokemon_ataque y conserva los que llegan a 150.
SELECT e.nombre AS especie, f.nombre AS forma, COUNT(*) AS ataques
FROM pokemon_ataque pa
JOIN pokemon p ON p.id_pokemon = pa.id_pokemon
JOIN especie e ON e.numero_nacional = p.numero_nacional
JOIN forma f   ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
GROUP BY p.id_pokemon, e.nombre, f.nombre
HAVING COUNT(*) >= 150
ORDER BY ataques DESC, especie, forma;

-- @consulta P11
-- @titulo Ataques que ningún pokémon aprende
-- @conceptos LEFT JOIN, IS NULL
-- @explicacion El LEFT JOIN conserva todos los ataques; los que no tienen pareja en pokemon_ataque quedan con NULL. Son los Movimientos Z y Dinamax.
SELECT a.nombre AS ataque, t.nombre AS tipo, g.nombre AS generacion
FROM ataque a
JOIN tipo t       ON t.id_tipo = a.id_tipo
JOIN generacion g ON g.id_generacion = a.id_generacion
LEFT JOIN pokemon_ataque pa ON pa.id_ataque = a.id_ataque
WHERE pa.id_ataque IS NULL
ORDER BY g.id_generacion, a.nombre;

-- @consulta P12
-- @titulo Especies mucho más veloces que el promedio
-- @conceptos Vista, subconsulta en el WHERE
-- @explicacion Consulta la vista v_pokedex_nacional y compara cada velocidad con el promedio general, calculado en una subconsulta.
SELECT v.numero_nacional, v.nombre, v.region, v.velocidad_base
FROM v_pokedex_nacional v
WHERE v.velocidad_base > (SELECT AVG(p.velocidad_base) * 1.8
                          FROM pokemon p
                          WHERE p.es_principal = 1)
ORDER BY v.velocidad_base DESC, v.nombre;

-- @consulta P13
-- @titulo Imágenes normales y variocolor por categoría de forma
-- @conceptos JOIN, LEFT JOIN, GROUP BY, SUM con CASE
-- @explicacion Cuenta cuántas formas hay en cada categoría y cuántas imágenes de cada color tienen.
SELECT cf.nombre AS categoria,
       COUNT(DISTINCT f.id_forma) AS formas,
       SUM(CASE WHEN i.es_variocolor = 0 THEN 1 ELSE 0 END) AS imagenes_normales,
       SUM(CASE WHEN i.es_variocolor = 1 THEN 1 ELSE 0 END) AS imagenes_variocolor
FROM categoria_forma cf
JOIN forma f       ON f.id_categoria_forma = cf.id_categoria_forma
LEFT JOIN imagen i ON i.id_forma = f.id_forma
GROUP BY cf.id_categoria_forma, cf.nombre
ORDER BY cf.id_categoria_forma;

-- @consulta P14
-- @titulo Especies con megaevolución y también Gigamax
-- @conceptos JOIN de cuatro tablas, WHERE con IN, HAVING con COUNT(DISTINCT)
-- @explicacion Se filtran las formas de esas dos categorías y HAVING exige que la especie tenga las dos.
SELECT e.numero_nacional, e.nombre, COUNT(DISTINCT f.id_forma) AS formas_especiales
FROM especie e
JOIN pokemon p          ON p.numero_nacional = e.numero_nacional
JOIN forma f            ON f.id_pokemon = p.id_pokemon
JOIN categoria_forma cf ON cf.id_categoria_forma = f.id_categoria_forma
WHERE cf.nombre IN ('Megaevolución', 'Gigamax')
GROUP BY e.numero_nacional, e.nombre
HAVING COUNT(DISTINCT cf.id_categoria_forma) = 2
ORDER BY e.numero_nacional;

-- @consulta P15
-- @titulo Especies que aprenden Vuelo y Surf a la vez
-- @conceptos JOIN, WHERE con IN, GROUP BY, HAVING (división relacional)
-- @explicacion Se buscan los dos ataques (19 = Vuelo, 57 = Surf) y HAVING conserva las especies que tienen ambos.
SELECT e.numero_nacional, e.nombre
FROM pokemon_ataque pa
JOIN pokemon p ON p.id_pokemon = pa.id_pokemon AND p.es_principal = 1
JOIN especie e ON e.numero_nacional = p.numero_nacional
WHERE pa.id_ataque IN (19, 57)
GROUP BY e.numero_nacional, e.nombre
HAVING COUNT(*) = 2
ORDER BY e.numero_nacional;

-- @consulta P16
-- @titulo Los tres más veloces de cada región
-- @conceptos Expresión de tabla común (WITH), función de ventana RANK
-- @explicacion RANK numera las especies dentro de cada región por velocidad; la consulta externa conserva los tres primeros puestos.
WITH clasificacion AS (
  SELECT v.id_region, v.region, v.nombre, v.velocidad_base,
         RANK() OVER (PARTITION BY v.id_region ORDER BY v.velocidad_base DESC) AS puesto
  FROM v_pokedex_nacional v
)
SELECT region, puesto, nombre, velocidad_base
FROM clasificacion
WHERE puesto <= 3
ORDER BY id_region, puesto, nombre;

-- @consulta P17
-- @titulo Ataques de cada tipo por clase
-- @conceptos JOIN, GROUP BY, SUM con CASE, AVG
-- @explicacion Tabla cruzada: una fila por tipo y una columna por clase de ataque (1 = Estado, 2 = Físico, 3 = Especial).
SELECT t.nombre AS tipo,
       COUNT(*) AS ataques,
       SUM(CASE WHEN a.id_categoria_ataque = 2 THEN 1 ELSE 0 END) AS fisicos,
       SUM(CASE WHEN a.id_categoria_ataque = 3 THEN 1 ELSE 0 END) AS especiales,
       SUM(CASE WHEN a.id_categoria_ataque = 1 THEN 1 ELSE 0 END) AS de_estado,
       ROUND(AVG(a.potencia), 1) AS potencia_promedio
FROM ataque a
JOIN tipo t ON t.id_tipo = a.id_tipo
GROUP BY t.id_tipo, t.nombre
ORDER BY ataques DESC, tipo;

-- ───────────────────────────────────────────────────────────────────────────
-- @seccion Para practicar: más ejercicios
--   Más ejercicios de JOIN, GROUP BY, HAVING, subconsultas y LEFT JOIN.
-- ───────────────────────────────────────────────────────────────────────────

-- @consulta P18
-- @titulo Ataques de tipo Dragón con potencia de 100 o más
-- @conceptos JOIN de tres tablas, WHERE, ORDER BY
-- @explicacion El ataque solo guarda los identificadores de su tipo y de su clase. Los JOIN traen los nombres y WHERE deja los de tipo Dragón con potencia de 100 o más.
SELECT a.nombre AS ataque, ca.nombre AS clase, a.potencia, a.precision_pct, a.pp
FROM ataque a
JOIN tipo t              ON t.id_tipo = a.id_tipo
JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque
WHERE t.nombre = 'Dragón'
  AND a.potencia >= 100
ORDER BY a.potencia DESC, a.nombre, clase;

-- @consulta P19
-- @titulo Pokémon de un metro o menos que pesan 100 kg o más
-- @conceptos JOIN de tres tablas, WHERE con columnas DECIMAL, valores NULL
-- @explicacion Las medidas están en pokemon y los nombres en especie y forma. Los pokémon de peso desconocido (NULL) no aparecen, porque una comparación con NULL nunca se cumple.
SELECT e.nombre AS especie, f.nombre AS forma, p.altura_m, p.peso_kg
FROM pokemon p
JOIN especie e ON e.numero_nacional = p.numero_nacional
JOIN forma f   ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
WHERE p.altura_m <= 1.0
  AND p.peso_kg >= 100
ORDER BY p.peso_kg DESC, especie, forma;

-- @consulta P20
-- @titulo Megaevoluciones de Kanto con su imagen variocolor
-- @conceptos JOIN de cinco tablas, WHERE con tres condiciones
-- @explicacion Sube por la jerarquía: imagen, forma, pokémon y especie. WHERE deja las megaevoluciones de las especies de Kanto (región 1) y, de las dos imágenes de cada forma, la variocolor.
SELECT e.numero_nacional, e.nombre AS especie, f.nombre AS forma, i.ruta AS imagen_variocolor
FROM imagen i
JOIN forma f            ON f.id_forma = i.id_forma
JOIN categoria_forma cf ON cf.id_categoria_forma = f.id_categoria_forma
JOIN pokemon p          ON p.id_pokemon = f.id_pokemon
JOIN especie e          ON e.numero_nacional = p.numero_nacional
WHERE cf.nombre = 'Megaevolución'
  AND e.id_region = 1
  AND i.es_variocolor = 1
ORDER BY e.numero_nacional, f.nombre;

-- @consulta P21
-- @titulo Ataques de Fuego, Eléctrico o Hielo que aprende Gyarados
-- @conceptos JOIN de seis tablas por una relación N:M, WHERE con IN
-- @explicacion pokemon_ataque es el puente de la relación N:M entre pokémon y ataques. Se cruza desde la variante principal de Gyarados y IN deja los ataques de esos tres tipos.
SELECT a.nombre AS ataque, t.nombre AS tipo, ca.nombre AS clase, a.potencia
FROM especie e
JOIN pokemon p           ON p.numero_nacional = e.numero_nacional
JOIN pokemon_ataque pa   ON pa.id_pokemon = p.id_pokemon
JOIN ataque a            ON a.id_ataque = pa.id_ataque
JOIN tipo t              ON t.id_tipo = a.id_tipo
JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque
WHERE e.nombre = 'Gyarados'
  AND p.es_principal = 1
  AND t.nombre IN ('Fuego', 'Eléctrico', 'Hielo')
ORDER BY tipo, a.potencia DESC, ataque;

-- @consulta P22
-- @titulo Formas regionales que cambian de tipo primario
-- @conceptos JOIN entre dos vistas, WHERE que compara columnas de las dos
-- @explicacion Empareja cada forma regional (v_forma) con la forma principal de su especie (v_pokedex_nacional) y deja las que cambian de tipo primario: el Vulpix de Alola pasa de Fuego a Hielo.
SELECT vf.numero_nacional, vf.nombre_especie AS especie, vf.nombre_forma AS forma,
       vn.tipo_1 AS tipo_original, vf.tipo_1 AS tipo_regional
FROM v_forma vf
JOIN v_pokedex_nacional vn ON vn.numero_nacional = vf.numero_nacional
WHERE vf.categoria_forma = 'Forma regional'
  AND vf.id_tipo_1 <> vn.id_tipo_1
ORDER BY vf.numero_nacional, vf.nombre_forma;

-- @consulta P23
-- @titulo Categorías que comparten cinco especies o más
-- @conceptos GROUP BY sobre una tabla, COUNT, MIN, MAX, HAVING
-- @explicacion Agrupa las especies por su categoría de la Pokédex y HAVING descarta las categorías con menos de cinco. MIN y MAX muestran entre qué números nacionales se reparte cada una.
SELECT e.categoria, COUNT(*) AS especies,
       MIN(e.numero_nacional) AS primer_numero,
       MAX(e.numero_nacional) AS ultimo_numero
FROM especie e
GROUP BY e.categoria
HAVING COUNT(*) >= 5
ORDER BY especies DESC, e.categoria;

-- @consulta P24
-- @titulo Especies con ocho formas o más
-- @conceptos JOIN de tres tablas, GROUP BY, COUNT(DISTINCT), HAVING
-- @explicacion COUNT(*) cuenta las formas de cada especie y COUNT(DISTINCT) los pokémon que hay detrás: Unown reúne 28 formas en un solo pokémon y Pikachu reparte 17 en 17.
SELECT e.numero_nacional, e.nombre AS especie,
       COUNT(DISTINCT p.id_pokemon) AS pokemon,
       COUNT(*) AS formas
FROM especie e
JOIN pokemon p ON p.numero_nacional = e.numero_nacional
JOIN forma f   ON f.id_pokemon = p.id_pokemon
GROUP BY e.numero_nacional, e.nombre
HAVING COUNT(*) >= 8
ORDER BY formas DESC, e.numero_nacional;

-- @consulta P25
-- @titulo Regiones donde ningún legendario baja de 580 puntos
-- @conceptos Vista, WHERE antes de agrupar, GROUP BY, HAVING con MIN
-- @explicacion WHERE deja solo los legendarios antes de agrupar por región. Si el total más bajo del grupo llega a 580, todos lo alcanzan: con MIN, HAVING exige la condición al grupo entero.
SELECT v.region, COUNT(*) AS legendarios,
       MIN(v.total_base) AS total_minimo,
       MAX(v.total_base) AS total_maximo
FROM v_pokedex_nacional v
WHERE v.es_legendario = 1
GROUP BY v.id_region, v.region
HAVING MIN(v.total_base) >= 580
ORDER BY v.id_region;

-- @consulta P26
-- @titulo Especies cuyas variantes difieren en más de 100 puntos
-- @conceptos Vista, GROUP BY, COUNT(DISTINCT), HAVING con resta de agregados
-- @explicacion Reúne todas las formas de cada especie y compara su total de estadísticas más alto con el más bajo. Casi todas las megaevoluciones suman 100 puntos justos y por eso quedan fuera.
SELECT vf.numero_nacional, vf.nombre_especie AS especie,
       COUNT(DISTINCT vf.id_pokemon) AS variantes,
       MIN(vf.total_base) AS total_minimo,
       MAX(vf.total_base) AS total_maximo,
       MAX(vf.total_base) - MIN(vf.total_base) AS diferencia
FROM v_forma vf
GROUP BY vf.numero_nacional, vf.nombre_especie
HAVING MAX(vf.total_base) - MIN(vf.total_base) > 100
ORDER BY diferencia DESC, vf.numero_nacional;

-- @consulta P27
-- @titulo Pokédex regionales con 90 % de especies de otra región
-- @conceptos JOIN de cuatro tablas, GROUP BY, SUM con CASE, HAVING
-- @explicacion El CASE marca con 1 cada especie cuya región de origen no es la de la Pokédex que la registra. SUM cuenta las marcas y HAVING exige que lleguen al 90 % de las especies de esa Pokédex.
SELECT r.nombre AS region, pr.nombre AS pokedex_regional,
       COUNT(*) AS especies,
       SUM(CASE WHEN e.id_region <> pr.id_region THEN 1 ELSE 0 END) AS de_otra_region
FROM numero_regional nr
JOIN pokedex_regional pr ON pr.id_pokedex = nr.id_pokedex
JOIN region r            ON r.id_region = pr.id_region
JOIN especie e           ON e.numero_nacional = nr.numero_nacional
GROUP BY pr.id_pokedex, pr.nombre, r.nombre
HAVING SUM(CASE WHEN e.id_region <> pr.id_region THEN 1 ELSE 0 END) >= 0.9 * COUNT(*)
ORDER BY de_otra_region DESC, pr.nombre;

-- @consulta P28
-- @titulo Legendarios y míticos con megaevolución
-- @conceptos Subconsulta con IN, JOIN dentro de la subconsulta
-- @explicacion La subconsulta arma la lista de especies con alguna megaevolución y la consulta externa busca en ella a los legendarios y míticos. Con un JOIN, Mewtwo saldría dos veces por sus dos megaevoluciones.
SELECT e.numero_nacional, e.nombre, e.categoria, r.nombre AS region
FROM especie e
JOIN region r ON r.id_region = e.id_region
WHERE (e.es_legendario = 1 OR e.es_mitico = 1)
  AND e.numero_nacional IN (SELECT p.numero_nacional
                            FROM pokemon p
                            JOIN forma f            ON f.id_pokemon = p.id_pokemon
                            JOIN categoria_forma cf ON cf.id_categoria_forma = f.id_categoria_forma
                            WHERE cf.nombre = 'Megaevolución')
ORDER BY e.numero_nacional;

-- @consulta P29
-- @titulo El ataque más potente de cada tipo
-- @conceptos Subconsulta correlacionada, MAX
-- @explicacion La subconsulta calcula la potencia máxima del tipo del ataque que se está evaluando: depende de la fila externa (a.id_tipo) y por eso es correlacionada. Si hay empate, salen todos.
SELECT t.nombre AS tipo, a.nombre AS ataque, ca.nombre AS clase, a.potencia
FROM ataque a
JOIN tipo t              ON t.id_tipo = a.id_tipo
JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque
WHERE a.potencia = (SELECT MAX(a2.potencia)
                    FROM ataque a2
                    WHERE a2.id_tipo = a.id_tipo)
ORDER BY a.potencia DESC, tipo, ataque, clase;

-- @consulta P30
-- @titulo Promedio de ataques que aprende un pokémon de cada tipo
-- @conceptos Tabla derivada (subconsulta en el FROM), AVG de un COUNT
-- @explicacion No se puede promediar un conteo en un solo paso: la subconsulta cuenta los ataques de cada pokémon y la consulta externa promedia esos conteos por tipo primario.
SELECT t.nombre AS tipo,
       COUNT(*) AS pokemon,
       ROUND(AVG(conteo.ataques), 1) AS ataques_promedio,
       MAX(conteo.ataques) AS ataques_maximo
FROM (SELECT pa.id_pokemon, COUNT(*) AS ataques
      FROM pokemon_ataque pa
      GROUP BY pa.id_pokemon) AS conteo
JOIN forma f       ON f.id_pokemon = conteo.id_pokemon AND f.es_principal = 1
JOIN forma_tipo ft ON ft.id_forma = f.id_forma AND ft.posicion = 1
JOIN tipo t        ON t.id_tipo = ft.id_tipo
GROUP BY t.id_tipo, t.nombre
ORDER BY ataques_promedio DESC, tipo;

-- @consulta P31
-- @titulo Pokémon con voz clásica en cada región
-- @conceptos LEFT JOIN con condición en el ON, COUNT(*) y COUNT(columna)
-- @explicacion COUNT(*) cuenta todos los pokémon y COUNT(v.id_pokemon) solo los que tienen voz clásica. La condición es_clasica = 1 va en el ON: en el WHERE, las regiones sin voces clásicas desaparecerían.
SELECT r.nombre AS region, g.nombre AS generacion,
       COUNT(*) AS pokemon,
       COUNT(v.id_pokemon) AS con_voz_clasica
FROM region r
JOIN generacion g ON g.id_generacion = r.id_generacion
JOIN especie e    ON e.id_region = r.id_region
JOIN pokemon p    ON p.numero_nacional = e.numero_nacional
LEFT JOIN voz v   ON v.id_pokemon = p.id_pokemon AND v.es_clasica = 1
GROUP BY r.id_region, r.nombre, g.nombre
ORDER BY r.id_region;

-- @consulta P32
-- @titulo Especies ausentes de las Pokédex de su propia región
-- @conceptos Dos LEFT JOIN encadenados, GROUP BY, HAVING con COUNT(columna)
-- @explicacion Cada especie se cruza con las Pokédex de su región de origen y luego con su número en cada una. Si no figura en ninguna, nr queda en NULL en todo el grupo y COUNT(nr.numero_nacional) da 0.
SELECT e.numero_nacional, e.nombre, r.nombre AS region,
       COUNT(pr.id_pokedex) AS pokedex_de_su_region
FROM especie e
JOIN region r                 ON r.id_region = e.id_region
LEFT JOIN pokedex_regional pr ON pr.id_region = e.id_region
LEFT JOIN numero_regional nr  ON nr.id_pokedex = pr.id_pokedex
                             AND nr.numero_nacional = e.numero_nacional
GROUP BY e.numero_nacional, e.nombre, r.nombre
HAVING COUNT(nr.numero_nacional) = 0
ORDER BY e.numero_nacional;
