'use strict';
/**
 * Configuración de la aplicación. Los valores se leen del archivo .env de la raíz
 * (lo crea el instalador) y se pueden sobrescribir con variables de entorno.
 */
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');

/** Lee un archivo .env sencillo: líneas CLAVE=valor; las que empiezan por # son comentarios. */
function leerEnv(ruta) {
  const valores = {};
  if (!fs.existsSync(ruta)) return valores;
  for (const linea of fs.readFileSync(ruta, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/i);
    if (!m || linea.trim().startsWith('#')) continue;
    valores[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return valores;
}

const env = { ...leerEnv(path.join(RAIZ, '.env')), ...process.env };

module.exports = {
  raiz: RAIZ,
  puerto: Number(env.PUERTO || 3000),
  equipo: (env.EQUIPO || '').split(',').map((n) => n.trim()).filter(Boolean),
  universidad: env.UNIVERSIDAD || 'Universidad El Bosque',
  asignatura: env.ASIGNATURA || 'Bases de Datos',
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'pokedex_app',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'pokedex',
  },
};
