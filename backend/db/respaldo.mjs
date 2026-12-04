import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, mkdtemp, readFile, rename, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync, gunzipSync } from "node:zlib";
import Database from "better-sqlite3";

const BASE = fileURLToPath(new URL("./school.db", import.meta.url));
const RESPALDO = fileURLToPath(new URL("./school.db.enc", import.meta.url));
const FORMATO = Buffer.from("Universidad SQLite AES-256-GCM v1\n");
const TAM_NONCE = 12;
const TAM_ETIQUETA = 16;

async function cargarClave(ruta, crear) {
  let texto;
  try {
    texto = await readFile(ruta, "utf8");
  } catch (error) {
    if (!crear || error.code !== "ENOENT") throw error;
    const clave = randomBytes(32);
    await writeFile(ruta, clave.toString("hex") + "\n", { flag: "wx", mode: 0o600 });
    return clave;
  }
  if (!/^[0-9a-f]{64}$/i.test(texto.trim())) throw new Error("El archivo no contiene una clave válida.");
  return Buffer.from(texto.trim(), "hex");
}

function cifrar(base, clave) {
  const nonce = randomBytes(TAM_NONCE);
  const cifrador = createCipheriv("aes-256-gcm", clave, nonce).setAAD(FORMATO);
  const datos = Buffer.concat([cifrador.update(gzipSync(base)), cifrador.final()]);
  return Buffer.concat([FORMATO, nonce, cifrador.getAuthTag(), datos]);
}

function descifrar(respaldo, clave) {
  const finNonce = FORMATO.length + TAM_NONCE;
  const finEtiqueta = finNonce + TAM_ETIQUETA;
  if (respaldo.length <= finEtiqueta || !respaldo.subarray(0, FORMATO.length).equals(FORMATO)) {
    throw new Error("El formato del respaldo no es válido.");
  }
  // La base solo se escribe si se verifica la etiqueta de autenticación completa.
  const descifrador = createDecipheriv("aes-256-gcm", clave, respaldo.subarray(FORMATO.length, finNonce))
    .setAAD(FORMATO).setAuthTag(respaldo.subarray(finNonce, finEtiqueta));
  try {
    return gunzipSync(Buffer.concat([descifrador.update(respaldo.subarray(finEtiqueta)), descifrador.final()]));
  } catch {
    throw new Error("La clave no coincide con el respaldo o el archivo está dañado.");
  }
}

function verificarIntegridad(ubicacion) {
  const db = new Database(ubicacion, { readonly: true, fileMustExist: true });
  try {
    if (db.pragma("integrity_check", { simple: true }) !== "ok") {
      throw new Error("SQLite detectó errores en el respaldo.");
    }
  } finally {
    db.close();
  }
}

async function exportar(temporal, clave) {
  const origen = new Database(BASE, { readonly: true, fileMustExist: true });
  try {
    // La copia de SQLite incluye las transacciones confirmadas aunque el servidor esté en uso.
    await origen.backup(temporal);
  } finally {
    origen.close();
  }
  verificarIntegridad(temporal);
  const salida = RESPALDO + "." + randomBytes(8).toString("hex") + ".tmp";
  try {
    await writeFile(salida, cifrar(await readFile(temporal), clave), { flag: "wx" });
    await rename(salida, RESPALDO);
  } finally {
    await unlink(salida).catch(ignorarInexistente);
  }
  console.log("Respaldo cifrado guardado en backend/db/school.db.enc.");
}

async function restaurar(temporal, clave) {
  await writeFile(temporal, descifrar(await readFile(RESPALDO), clave), { mode: 0o600 });
  verificarIntegridad(temporal);
  try {
    await copyFile(temporal, BASE, constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code === "EEXIST") throw new Error("school.db ya existe. Detén el backend y conserva la base anterior antes de restaurar.");
    throw error;
  }
  console.log("Base restaurada en backend/db/school.db.");
}

function ignorarInexistente(error) {
  if (error.code !== "ENOENT") throw error;
}

try {
  const [accion, archivoClave, ...extra] = process.argv.slice(2);
  if (!["exportar", "restaurar"].includes(accion) || !archivoClave || extra.length) {
    throw new Error("Uso: node backend/db/respaldo.mjs <exportar|restaurar> <archivo-clave>");
  }
  const clave = await cargarClave(resolve(archivoClave), accion === "exportar");
  const carpeta = await mkdtemp(join(tmpdir(), "universidad-respaldo-"));
  const temporal = join(carpeta, "school.db");
  try {
    await (accion === "exportar" ? exportar(temporal, clave) : restaurar(temporal, clave));
  } finally {
    for (const archivo of [temporal, temporal + "-wal", temporal + "-shm", temporal + "-journal"]) {
      await unlink(archivo).catch(ignorarInexistente);
    }
    await rmdir(carpeta);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
