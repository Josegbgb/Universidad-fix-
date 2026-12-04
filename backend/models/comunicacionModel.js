import db, { all, get, run, transaction } from "../src/db.js";
import { CUENTA_HABILITADA } from "./userModels.js";

export const ROLES_USUARIO = ["estudiante", "profesor", "admin"];
const EVENTOS = {
  carga_nota: {
    titulo: "Carga de notas", roles: ["estudiante", "representante", "admin"], predeterminados: ["estudiante"],
    variables: ["estudiante", "periodo", "curso", "asignatura", "lapso", "evaluacion", "nota"],
    texto: "Hola, {{estudiante}}. Se registró una calificación de {{asignatura}} en {{evaluacion}} ({{periodo}}, {{curso}}). Nota: {{nota}}.",
  },
  recordatorio_notas: {
    titulo: "Recordatorio de carga", roles: ["profesor"], predeterminados: ["profesor"],
    variables: ["profesor", "periodo", "lapso", "cantidad", "detalle"],
    texto: "Hola, {{profesor}}. Tienes {{cantidad}} calificaciones por registrar en {{periodo}} ({{lapso}}).\n{{detalle}}",
  },
  fase_abierta: {
    titulo: "Apertura de fase", roles: ROLES_USUARIO, predeterminados: ["admin"],
    variables: ["fase", "periodo"], texto: "Se abrió {{fase}} en el período {{periodo}}.",
  },
  fase_cerrada: {
    titulo: "Cierre de fase", roles: ROLES_USUARIO, predeterminados: ["admin"],
    variables: ["fase", "periodo"], texto: "Se cerró {{fase}} en el período {{periodo}}.",
  },
  nuevo_periodo: {
    titulo: "Período escolar activo", roles: ROLES_USUARIO, predeterminados: ["admin"],
    variables: ["periodo"], texto: "El período escolar {{periodo}} está activo en el sistema.",
  },
  resultado_final: {
    titulo: "Resultado final del estudiante", roles: ["estudiante", "representante"], predeterminados: ["estudiante", "representante"],
    variables: ["estudiante", "periodo", "resultado", "detalle"],
    texto: "Hola, {{estudiante}}. Tu resultado del período {{periodo}} es {{resultado}}. {{detalle}}",
  },
};

export class ComunicacionModel {
  static iniciar() {
    db.exec(`
      CREATE TABLE IF NOT EXISTS telegram_plantillas (
        evento TEXT PRIMARY KEY, texto TEXT NOT NULL, activa INTEGER NOT NULL, roles TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS telegram_despachos (
        id INTEGER PRIMARY KEY, evento TEXT NOT NULL, destinatarios INTEGER NOT NULL,
        sinTelegram INTEGER NOT NULL, creado_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS telegram_entregas (
        id INTEGER PRIMARY KEY, id_despacho INTEGER NOT NULL REFERENCES telegram_despachos(id),
        id_vinculacion INTEGER NOT NULL, chat_id TEXT NOT NULL, mensaje TEXT,
        estado TEXT NOT NULL DEFAULT 'pendiente'
      );
      CREATE INDEX IF NOT EXISTS idx_telegram_entregas_pendientes ON telegram_entregas(estado, id);
      CREATE INDEX IF NOT EXISTS idx_telegram_entregas_despacho ON telegram_entregas(id_despacho);
    `);
    if (!db.pragma("table_info(telegram_vinculaciones)").some(({ name }) => name === "bloqueado_at")) {
      db.exec("ALTER TABLE telegram_vinculaciones ADD COLUMN bloqueado_at TEXT");
    }
    const crear = db.prepare("INSERT OR IGNORE INTO telegram_plantillas (evento, texto, activa, roles) VALUES (?, ?, 1, ?)");
    transaction(() => {
      for (const [evento, datos] of Object.entries(EVENTOS)) crear.run(evento, datos.texto, JSON.stringify(datos.predeterminados));
      // La respuesta de una entrega interrumpida es desconocida. Se registra sin duplicar el mensaje.
      run("UPDATE telegram_entregas SET estado = 'fallido', mensaje = NULL WHERE estado = 'enviando'");
    })();
  }

  static plantillas() {
    return Object.keys(EVENTOS).map((evento) => this.plantilla(evento));
  }

  static plantilla(evento) {
    if (!Object.hasOwn(EVENTOS, evento)) throw new Error("PLANTILLA_NO_ENCONTRADA");
    const fila = get("SELECT * FROM telegram_plantillas WHERE evento = ?", [evento]);
    const { titulo, variables, roles: permitidos } = EVENTOS[evento];
    return { ...fila, activa: Boolean(fila.activa), roles: JSON.parse(fila.roles), titulo, variables, permitidos };
  }

  static guardarPlantilla(evento, { texto, roles, activa }) {
    const plantilla = this.plantilla(evento);
    if (typeof texto !== "string" || !texto.trim() || texto.length > 2000 ||
        typeof activa !== "boolean" || !Array.isArray(roles) ||
        roles.some((rol) => !plantilla.permitidos.includes(rol)) || (activa && !roles.length)) {
      throw new Error("PLANTILLA_INVALIDA");
    }
    const variables = /\{\{\s*([a-z_]+)\s*\}\}/g;
    if ([...texto.matchAll(variables)].some(([, clave]) => !plantilla.variables.includes(clave)) ||
        /\{\{|\}\}/.test(texto.replace(variables, ""))) throw new Error("VARIABLE_INVALIDA");
    run("UPDATE telegram_plantillas SET texto = ?, roles = ?, activa = ? WHERE evento = ?", [
      texto.trim(), JSON.stringify([...new Set(roles)]), Number(activa), evento,
    ]);
    return this.plantilla(evento);
  }

  static directorio() {
    return all(`SELECT u.id, u.role AS rol, u.email,
      COALESCE(NULLIF(TRIM(COALESCE(e.nombre, p.nombre, a.nombre, '') || ' ' || COALESCE(e.apellido, p.apellido, a.apellido, '')), ''), u.email) AS nombre,
      v.username, v.updated_at,
      CASE WHEN v.id IS NULL THEN 'sin_vincular' WHEN v.bloqueado_at IS NOT NULL THEN 'bloqueado' ELSE 'vinculado' END AS estado
      FROM usuarios u
      LEFT JOIN estudiantes e ON e.id_usuario = u.id AND e.deleted_at IS NULL
      LEFT JOIN profesores p ON p.id_usuario = u.id AND p.deleted_at IS NULL
      LEFT JOIN administradores a ON a.id_usuario = u.id AND a.deleted_at IS NULL
      LEFT JOIN telegram_vinculaciones v ON v.tipo_entidad = 'usuario' AND v.id_entidad = u.id
      WHERE ${CUENTA_HABILITADA}
      ORDER BY nombre COLLATE NOCASE, u.id`);
  }

  static crearDespacho(evento, destinos) {
    return transaction(() => {
      const enviables = destinos.filter(({ vinculo }) => vinculo && !vinculo.bloqueado_at);
      const { lastInsertRowid: id } = run("INSERT INTO telegram_despachos (evento, destinatarios, sinTelegram) VALUES (?, ?, ?)", [
        evento, destinos.length, destinos.length - enviables.length,
      ]);
      const insertar = db.prepare("INSERT INTO telegram_entregas (id_despacho, id_vinculacion, chat_id, mensaje) VALUES (?, ?, ?, ?)");
      for (const { vinculo, mensaje } of enviables) insertar.run(id, vinculo.id, vinculo.chat_id, mensaje);
      return this.despachos(id)[0];
    })();
  }

  static despachos(id = null) {
    return all(`SELECT d.*, COUNT(CASE WHEN e.estado = 'enviado' THEN 1 END) AS enviados,
      COUNT(CASE WHEN e.estado = 'fallido' THEN 1 END) AS fallidos,
      COUNT(CASE WHEN e.estado IN ('pendiente','enviando') THEN 1 END) AS pendientes
      FROM telegram_despachos d LEFT JOIN telegram_entregas e ON d.id = e.id_despacho
      WHERE (? IS NULL OR d.id = ?) GROUP BY d.id ORDER BY d.id DESC LIMIT 40`, [id, id]);
  }

  static tomarEntrega() {
    return get(`UPDATE telegram_entregas SET estado = 'enviando'
      WHERE id = (SELECT id FROM telegram_entregas WHERE estado = 'pendiente' ORDER BY id LIMIT 1)
      RETURNING id, id_vinculacion, chat_id, mensaje`);
  }

  static vinculoDisponible(entrega) {
    return Boolean(get(`SELECT 1 FROM telegram_vinculaciones v WHERE v.id = ? AND v.chat_id = ? AND v.bloqueado_at IS NULL
      AND ((v.tipo_entidad = 'usuario' AND EXISTS (SELECT 1 FROM usuarios u WHERE u.id = v.id_entidad AND ${CUENTA_HABILITADA}))
        OR (v.tipo_entidad = 'representante' AND EXISTS (SELECT 1 FROM representantes WHERE id = v.id_entidad AND deleted_at IS NULL)))`,
    [entrega.id_vinculacion, entrega.chat_id]));
  }

  static cerrarEntrega(entrega, estado, bloqueado = false) {
    run("UPDATE telegram_entregas SET estado = ?, mensaje = NULL WHERE id = ?", [estado, entrega.id]);
    if (bloqueado) run("UPDATE telegram_vinculaciones SET bloqueado_at = CURRENT_TIMESTAMP WHERE id = ? AND chat_id = ?", [entrega.id_vinculacion, entrega.chat_id]);
  }
}
