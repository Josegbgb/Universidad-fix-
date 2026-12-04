import Database from "better-sqlite3";
import path from "path";

const dbPath = path.join(process.cwd(), "db", "school.db");
const db = new Database(dbPath);

// El egreso desactiva la cuenta junto con el cambio académico, en cualquier flujo que lo registre.
// Si se revierte el egreso, se recupera el estado que tenía antes, incluso si ya estaba desactivada.
if (db.pragma("table_info(estudiantes)").some(({ name }) => name === "egresado") &&
    !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'trg_estudiante_egreso_acceso'").get()) {
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'trg_estudiante_egreso_acceso'").get()) return;
    if (!db.pragma("table_info(estudiantes)").some(({ name }) => name === "cuenta_activa_antes_de_egresar")) {
      db.exec("ALTER TABLE estudiantes ADD COLUMN cuenta_activa_antes_de_egresar INTEGER CHECK (cuenta_activa_antes_de_egresar IN (0, 1))");
    }
    db.exec(`
      UPDATE estudiantes
      SET cuenta_activa_antes_de_egresar = (SELECT activo FROM usuarios WHERE id = estudiantes.id_usuario AND role = 'estudiante')
      WHERE egresado = 1 AND id_usuario IS NOT NULL;
      UPDATE usuarios SET activo = 0
      WHERE role = 'estudiante' AND id IN (SELECT id_usuario FROM estudiantes WHERE egresado = 1);

      CREATE TRIGGER trg_estudiante_egreso_acceso AFTER UPDATE OF egresado ON estudiantes
      WHEN OLD.egresado IS NOT NEW.egresado
      BEGIN
        UPDATE estudiantes SET cuenta_activa_antes_de_egresar = (
          SELECT activo FROM usuarios WHERE id = NEW.id_usuario AND role = 'estudiante'
        ) WHERE id = NEW.id AND NEW.egresado = 1;
        UPDATE usuarios SET activo = CASE WHEN NEW.egresado = 1 THEN 0
          ELSE COALESCE(OLD.cuenta_activa_antes_de_egresar, activo) END
        WHERE id = NEW.id_usuario AND role = 'estudiante';
        UPDATE estudiantes SET cuenta_activa_antes_de_egresar = NULL WHERE id = NEW.id AND NEW.egresado = 0;
      END;
    `);
  }).immediate();
}

// Completa los datos de la sábana en bases existentes sin reconstruir las matrículas.
const columnasMatricula = () => db.pragma("table_info(rel_estudiante_grado)");
const tieneOrientadores = () => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'orientador_grado_periodo'").get());
if (columnasMatricula().length && (!columnasMatricula().some((c) => c.name === "lapso_retiro") || !tieneOrientadores())) {
  db.transaction(() => {
    if (!columnasMatricula().some((c) => c.name === "lapso_retiro")) {
      db.exec("ALTER TABLE rel_estudiante_grado ADD COLUMN lapso_retiro INTEGER CHECK (lapso_retiro BETWEEN 1 AND 3)");
    }
    db.exec(`CREATE TABLE IF NOT EXISTS orientador_grado_periodo (
      id_grado INTEGER NOT NULL REFERENCES grados(id) ON DELETE CASCADE,
      id_periodo INTEGER NOT NULL REFERENCES periodos_escolares(id) ON DELETE CASCADE,
      id_profesor INTEGER NOT NULL REFERENCES profesores(id) ON DELETE CASCADE,
      PRIMARY KEY (id_grado, id_periodo)
    )`);
  }).immediate();
}

// exporta funciones helpers que usas en tus modelos (all, get, run)
export function all(sql, params = []) {
  return db.prepare(sql).all(params);
}

export function get(sql, params = []) {
  return db.prepare(sql).get(params);
}

export function run(sql, params = []) {
  try {
    const stmt = db.prepare(sql);
    return stmt.run(params);
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      // 🔥 NO HAGAS THROW - devuelve un objeto con el error
      if (
        error.message.includes("profesores.telefono") ||
        error.message.includes("estudiantes.telefono") ||
        error.message.includes("administradores.telefono")
      ) {
        return { error: "TELEFONO_DUPLICADO_GLOBAL" };
      }

      if (
        error.message.includes("profesores.cedula") ||
        error.message.includes("estudiantes.cedula") ||
        error.message.includes("administradores.cedula")
      ) {
        return { error: "CEDULA_DUPLICADA_GLOBAL" };
      }

      if (error.message.includes("usuarios.email")) {
        return { error: "USER_EMAIL_DUPLICADO" };
      }

      if (error.message.includes("telefono")) {
        return { error: "TELEFONO_DUPLICADO_EN_TABLA" };
      }
      if (error.message.includes("correo")) {
        return { error: "CORREO_DUPLICADO_EN_TABLA" };
      }
      if (error.message.includes("cedula")) {
        return { error: "CEDULA_DUPLICADA_EN_TABLA" };
      }
    }
    console.log("🔥 ERROR CRUDO:", error.message); // 👈 AGREGAR ESTO

    // Para errores de triggers globales
    if (
      error.message.includes("CEDULA_DUPLICADA_GLOBAL") ||
      error.message.includes("CORREO_DUPLICADO_GLOBAL") ||
      error.message.includes("TELEFONO_DUPLICADO_GLOBAL")
    ) {
      return { error: error.message };
    }

    // cualquier otro error sí lo lanzas
    throw error;
  }
}
export default db;

export const transaction = (fn) => db.transaction(fn);
