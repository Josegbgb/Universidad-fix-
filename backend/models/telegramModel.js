import crypto from "crypto";
import db, { all, get, run, transaction } from "../src/db.js";
import { materiasQueRepite } from "./cursadoModel.js";
import { CUENTA_HABILITADA } from "./userModels.js";

const OWNER_TYPES = ["usuario", "representante"];
const CODE_TTL_MS = 15 * 60 * 1000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export class TelegramModel {
  static ensureSchema() {
    // Cambio: tablas separadas para soportar usuarios auth y representantes.
    db.exec(`
      CREATE TABLE IF NOT EXISTS telegram_vinculaciones (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tipo_entidad TEXT NOT NULL CHECK(tipo_entidad IN ('usuario','representante')),
        id_entidad INTEGER NOT NULL,
        chat_id TEXT NOT NULL UNIQUE,
        username TEXT,
        first_name TEXT,
        last_name TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(tipo_entidad, id_entidad)
      );

      CREATE TABLE IF NOT EXISTS telegram_codigos_vinculacion (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tipo_entidad TEXT NOT NULL CHECK(tipo_entidad IN ('usuario','representante')),
        id_entidad INTEGER NOT NULL,
        codigo TEXT NOT NULL UNIQUE,
        expira_at TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(tipo_entidad, id_entidad)
      );

      CREATE INDEX IF NOT EXISTS idx_telegram_codigo
      ON telegram_codigos_vinculacion(codigo, expira_at);
    `);
  }

  static generarCodigo({ tipo_entidad, id_entidad }) {
    this._validarOwner(tipo_entidad, id_entidad);

    const expiraAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
    const crear = transaction(() => {
      let codigo = this._codigoCorto();
      let intentos = 0;

      while (
        get("SELECT 1 FROM telegram_codigos_vinculacion WHERE codigo = ?", [
          codigo,
        ])
      ) {
        intentos += 1;
        if (intentos > 10) throw new Error("NO_SE_PUDO_GENERAR_CODIGO");
        codigo = this._codigoCorto();
      }

      // Cambio: cada solicitud reemplaza el codigo anterior no usado.
      run(
        `DELETE FROM telegram_codigos_vinculacion
         WHERE tipo_entidad = ? AND id_entidad = ?`,
        [tipo_entidad, id_entidad],
      );
      run(
        `INSERT INTO telegram_codigos_vinculacion
           (tipo_entidad, id_entidad, codigo, expira_at)
         VALUES (?, ?, ?, ?)`,
        [tipo_entidad, id_entidad, codigo, expiraAt],
      );

      return { codigo, expira_at: expiraAt };
    });

    return crear();
  }

  static getEstadoVinculacion({ tipo_entidad, id_entidad }) {
    this._validarOwner(tipo_entidad, id_entidad);
    return get(
      `SELECT id, tipo_entidad, id_entidad, username, created_at, updated_at, bloqueado_at
       FROM telegram_vinculaciones
       WHERE tipo_entidad = ? AND id_entidad = ?`,
      [tipo_entidad, id_entidad],
    );
  }

  static desvincularUsuario(id) {
    this._validarOwner("usuario", id);
    transaction(() => {
      run("DELETE FROM telegram_vinculaciones WHERE tipo_entidad = 'usuario' AND id_entidad = ?", [id]);
      run("DELETE FROM telegram_codigos_vinculacion WHERE tipo_entidad = 'usuario' AND id_entidad = ?", [id]);
    })();
  }

  static vincularChatConCodigo({
    codigo,
    chat_id,
    username,
    first_name,
    last_name,
  }) {
    const limpio = this._normalizarCodigo(codigo);
    if (!limpio) throw new Error("CODIGO_INVALIDO");

    return transaction(() => {
      const registro = get(
        `SELECT * FROM telegram_codigos_vinculacion WHERE codigo = ? AND expira_at > ?`,
        [limpio, new Date().toISOString()],
      );
      if (!registro) throw new Error("CODIGO_INVALIDO_O_EXPIRADO");
      const existe = registro.tipo_entidad === "usuario"
        ? this.getPerfilUsuario(registro.id_entidad)
        : this.getRepresentanteBasico(registro.id_entidad);
      if (!existe) throw new Error("CODIGO_INVALIDO_O_EXPIRADO");

      const chatId = String(chat_id);
      const chatActual = get(
        `SELECT tipo_entidad, id_entidad FROM telegram_vinculaciones WHERE chat_id = ?`,
        [chatId],
      );

      if (chatActual && (chatActual.tipo_entidad !== registro.tipo_entidad || chatActual.id_entidad !== registro.id_entidad)) {
        throw new Error("CHAT_YA_VINCULADO");
      }

      run(
        `INSERT INTO telegram_vinculaciones
           (tipo_entidad, id_entidad, chat_id, username, first_name, last_name)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(tipo_entidad, id_entidad)
         DO UPDATE SET
           chat_id = excluded.chat_id,
           username = excluded.username,
           first_name = excluded.first_name,
           last_name = excluded.last_name,
           bloqueado_at = NULL,
           updated_at = CURRENT_TIMESTAMP`,
        [
          registro.tipo_entidad,
          registro.id_entidad,
          chatId,
          username ?? null,
          first_name ?? null,
          last_name ?? null,
        ],
      );

      // El código se consume dentro de la misma transacción que registra el vínculo.
      run(`DELETE FROM telegram_codigos_vinculacion WHERE id = ?`, [
        registro.id,
      ]);
      return { tipo_entidad: registro.tipo_entidad, id_entidad: registro.id_entidad };
    }).immediate();
  }

  static getChatUsuario(id_usuario) {
    return this._getChat("usuario", id_usuario);
  }

  static getChatRepresentante(id_representante) {
    return this._getChat("representante", id_representante);
  }

  static getPerfilUsuario(id_usuario) {
    return get(
      `SELECT
         u.id,
         u.role,
         COALESCE(e.nombre, p.nombre, a.nombre) AS nombre,
         COALESCE(e.apellido, p.apellido, a.apellido) AS apellido
       FROM usuarios u
       LEFT JOIN estudiantes e ON e.id_usuario = u.id
       LEFT JOIN profesores p ON p.id_usuario = u.id
       LEFT JOIN administradores a ON a.id_usuario = u.id
       WHERE u.id = ? AND ${CUENTA_HABILITADA}`,
      [id_usuario],
    );
  }

  static getDetalleNota({
    id_rel_estudiante_grado,
    id_rel_grado_asignatura,
    id_lapso,
  }) {
    return get(
      `SELECT
         e.id AS id_estudiante,
         e.id_usuario AS id_usuario_estudiante,
         e.nombre,
         e.apellido,
         a.nombre AS asignatura,
         l.numero AS lapso,
         g.anio,
         g.seccion,
         pe.nombre AS periodo,
         CASE WHEN n.inasistente = 1 THEN 'IN' ELSE n.nota END AS nota
       FROM rel_estudiante_grado reg
       INNER JOIN estudiantes e ON e.id = reg.id_estudiante
       INNER JOIN rel_grado_asignatura rga ON rga.id = ?
       INNER JOIN asignaturas a ON a.id = rga.id_asignatura
       INNER JOIN lapsos l ON l.id = ?
       INNER JOIN grados g ON g.id = reg.id_grado
       INNER JOIN periodos_escolares pe ON pe.id = reg.id_periodo
       INNER JOIN notas n ON n.id_rel_estudiante_grado = reg.id AND n.id_rel_grado_asignatura = rga.id AND n.id_lapso = l.id AND n.id_periodo = pe.id
       WHERE reg.id = ?`,
      [id_rel_grado_asignatura, id_lapso, id_rel_estudiante_grado],
    );
  }

  static getRepresentantesPorEstudiante(id_estudiante) {
    return all(
      `SELECT r.id, r.nombre, r.apellido
       FROM rel_estudiante_representante rer
       INNER JOIN representantes r ON r.id = rer.id_representante
       WHERE rer.id_estudiante = ?
         AND rer.deleted_at IS NULL
         AND r.deleted_at IS NULL`,
      [id_estudiante],
    );
  }

  static getDetalleNotaDeFase(id) {
    return get(`SELECT e.id AS id_estudiante, e.id_usuario AS id_usuario_estudiante, e.nombre, e.apellido,
      a.nombre AS asignatura, p.nombre AS periodo, g.anio, g.seccion,
      CASE WHEN eap.fase = 'revision' AND EXISTS (SELECT 1 FROM fases_periodo f
        WHERE f.id_periodo = p.id AND f.fase = 'revision_especial' AND f.abierta = 1)
        THEN 'revision_especial' ELSE eap.fase END AS fase,
      CASE WHEN eap.inasistente = 1 THEN 'IN' ELSE eap.nota_obtenida END AS nota
      FROM estudiante_asignatura_pendiente eap JOIN estudiantes e ON e.id = eap.id_estudiante
      JOIN asignaturas a ON a.id = eap.id_asignatura JOIN grados g ON g.id = eap.id_grado_origen
      JOIN periodos_escolares p ON p.id = eap.id_periodo
      WHERE eap.id = ? AND e.deleted_at IS NULL`, [id]);
  }

  static getRepresentanteBasico(id_representante) {
    return get(
      `SELECT id, nombre, apellido
       FROM representantes
       WHERE id = ? AND deleted_at IS NULL`,
      [id_representante],
    );
  }

  static getAdminsActivos() {
    return all(
      `SELECT a.id, a.id_usuario, a.nombre, a.apellido
       FROM administradores a
       INNER JOIN usuarios u ON u.id = a.id_usuario
       WHERE a.deleted_at IS NULL
         AND u.deleted_at IS NULL
         AND u.activo = 1`,
    );
  }

  static getEstudianteBasico(id_estudiante) {
    return get(
      `SELECT id, id_usuario, nombre, apellido
       FROM estudiantes
       WHERE id = ? AND deleted_at IS NULL`,
      [id_estudiante],
    );
  }

  static getPeriodoActivo() {
    return get(`SELECT * FROM periodos_escolares WHERE activo = 1 AND cerrado = 0 LIMIT 1`);
  }

  static getProfesoresConNotasPendientes({ id_periodo, id_lapso }) {
    const params = [id_periodo, id_periodo];
    let lapsoWhere = "";

    if (id_lapso) {
      lapsoWhere = "AND l.numero = ?";
      params.push(id_lapso);
    }

    const filas = all(
      `SELECT
         p.id AS id_profesor,
         p.id_usuario,
         p.nombre,
         p.apellido,
         a.nombre AS asignatura,
         g.anio,
         g.seccion,
         l.numero AS lapso,
         reg.id AS matricula,
         rga.id AS relacion_asignatura,
         a.id AS id_asignatura
       FROM rel_asignatura_profesor rap
       INNER JOIN profesores p ON p.id = rap.id_profesor
       INNER JOIN rel_grado_asignatura rga ON rga.id = rap.id_rel_grado_asignatura
       INNER JOIN asignaturas a ON a.id = rga.id_asignatura
       INNER JOIN grados g ON g.id = rga.id_grado
       INNER JOIN rel_estudiante_grado reg
         ON reg.id_grado = g.id
        AND reg.id_periodo = ?
        AND reg.activo = 1
        AND reg.deleted_at IS NULL
       JOIN estudiantes e ON e.id = reg.id_estudiante AND e.deleted_at IS NULL AND e.egresado = 0
       CROSS JOIN lapsos l
       LEFT JOIN notas n
         ON n.id_rel_estudiante_grado = reg.id
        AND n.id_rel_grado_asignatura = rga.id
        AND n.id_lapso = l.id
        AND n.id_periodo = ?
       WHERE rap.deleted_at IS NULL
         AND rga.deleted_at IS NULL
         AND p.deleted_at IS NULL
         AND (p.id_usuario IS NULL OR EXISTS (SELECT 1 FROM usuarios u WHERE u.id = p.id_usuario AND ${CUENTA_HABILITADA}))
         ${lapsoWhere}
         AND n.id IS NULL
       ORDER BY p.apellido, p.nombre, g.anio, g.seccion, a.nombre, l.numero`,
      params,
    );
    const cursadas = new Map();
    const grupos = new Map();
    for (const fila of filas) {
      if (!cursadas.has(fila.matricula)) cursadas.set(fila.matricula, materiasQueRepite(fila.matricula));
      const permitidas = cursadas.get(fila.matricula);
      if (permitidas && !permitidas.has(fila.id_asignatura)) continue;
      const clave = `${fila.id_profesor}/${fila.relacion_asignatura}/${fila.lapso}`;
      if (!grupos.has(clave)) grupos.set(clave, { ...fila, pendientes: 0 });
      grupos.get(clave).pendientes++;
    }
    return [...grupos.values()];
  }

  static _getChat(tipo_entidad, id_entidad) {
    return get(
      `SELECT v.id, v.chat_id, v.bloqueado_at
       FROM telegram_vinculaciones v
       WHERE v.tipo_entidad = ? AND v.id_entidad = ?
         AND (v.tipo_entidad <> 'usuario' OR EXISTS (SELECT 1 FROM usuarios u WHERE u.id = v.id_entidad AND ${CUENTA_HABILITADA}))`,
      [tipo_entidad, id_entidad],
    );
  }

  static _validarOwner(tipo_entidad, id_entidad) {
    if (!OWNER_TYPES.includes(tipo_entidad)) throw new Error("TIPO_INVALIDO");
    if (!Number.isSafeInteger(id_entidad) || id_entidad < 1) throw new Error("ID_INVALIDO");
  }

  static _normalizarCodigo(codigo) {
    return String(codigo ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
  }

  static _codigoCorto() {
    let codigo = "";
    for (let i = 0; i < 10; i += 1) {
      const index = crypto.randomInt(0, CODE_ALPHABET.length);
      codigo += CODE_ALPHABET[index];
    }
    return codigo;
  }
}
