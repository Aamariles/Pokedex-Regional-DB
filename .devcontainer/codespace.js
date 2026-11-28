'use strict';
/**
 * Apoyo para GitHub Codespaces. Lo ejecuta solo la configuración de .devcontainer/:
 *
 *   node .devcontainer/codespace.js instalar   prepara la Pokédex (al crear el Codespace)
 *   node .devcontainer/codespace.js encender   enciende la página en el puerto 3000 (al iniciarlo)
 *
 * Termina siempre sin error para que el Codespace se abra aunque algo falle; el motivo queda en
 * el registro de creación y en los mensajes de instalar.js.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..');
const PUERTO_WEB = 3000;
const REGISTRO_WEB = '/tmp/pokedex-servidor.log';
const pausa = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** Espera hasta dos minutos a que MySQL acepte conexiones con el usuario administrador del contenedor. */
async function esperarMySQL() {
  const mysql = require('mysql2/promise');
  for (let intento = 1; intento <= 60; intento++) {
    try {
      const conexion = await mysql.createConnection({
        host: process.env.MYSQL_HOST || '127.0.0.1',
        port: Number(process.env.MYSQL_PORT) || 3306,
        user: process.env.MYSQL_USER || 'root',
        password: process.env.MYSQL_PASSWORD || '',
        connectTimeout: 3000,
      });
      await conexion.query('SELECT 1');
      await conexion.end();
      return true;
    } catch (error) {
      if (intento % 5 === 0) console.log(`Esperando a MySQL (${error.code || error.message})...`);
      await pausa(2000);
    }
  }
  return false;
}

function puertoEnUso(puerto) {
  return new Promise((resolver) => {
    const socket = net.connect({ host: '127.0.0.1', port: puerto });
    socket.once('connect', () => { socket.destroy(); resolver(true); });
    socket.once('error', () => resolver(false));
  });
}

async function instalar() {
  if (!(await esperarMySQL())) {
    console.log('MySQL no respondió a tiempo. Cuando esté encendido, ejecuta: node etl/instalar.js --si');
    return;
  }
  // MYSQL_USER y MYSQL_PASSWORD vienen del contenedor, así que el instalador no pregunta nada;
  // --si acepta también la descarga de las imágenes y voces.
  const resultado = spawnSync(process.execPath, ['etl/instalar.js', '--si'], { cwd: RAIZ, stdio: 'inherit', env: process.env });
  if (resultado.status !== 0) {
    console.log('\nLa instalación no terminó bien. Revisa los mensajes de arriba y reintenta con: node etl/instalar.js --si');
  }
}

async function encender() {
  if (!fs.existsSync(path.join(RAIZ, '.env'))) {
    console.log('La Pokédex todavía no está instalada. Ejecuta: node etl/instalar.js --si');
    return;
  }
  if (await puertoEnUso(PUERTO_WEB)) return; // ya está encendida
  if (!(await esperarMySQL())) {
    console.log('MySQL no respondió a tiempo, así que la página no se encendió. Ejecuta: npm start');
    return;
  }
  const salida = fs.openSync(REGISTRO_WEB, 'a');
  spawn(process.execPath, ['src/servidor.js'], { cwd: RAIZ, detached: true, stdio: ['ignore', salida, salida] }).unref();
  console.log(`Pokédex encendida en el puerto ${PUERTO_WEB} (registro en ${REGISTRO_WEB})`);
}

const ordenes = { instalar, encender };
const orden = ordenes[process.argv[2]];
if (!orden) {
  console.log('Uso: node .devcontainer/codespace.js instalar | encender');
} else {
  orden().catch((error) => console.log(`Codespace: ${error.message}`));
}
