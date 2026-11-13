
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database(path.join(__dirname, "school.db"), {
  readonly: true,
});

try {
  const resultados = db.prepare(`
    SELECT
      g.anio,
      g.seccion,
      a.nombre,
      rga.deleted_at,
      (
        SELECT COUNT(*)
        FROM notas n
        WHERE n.id_rel_grado_asignatura = rga.id
      ) AS notas,
      (
        SELECT COUNT(*)
        FROM rel_asignatura_profesor rap
        WHERE rap.id_rel_grado_asignatura = rga.id
          AND rap.deleted_at IS NULL
      ) AS profesores
    FROM rel_grado_asignatura rga
    JOIN grados g ON g.id = rga.id_grado
    JOIN asignaturas a ON a.id = rga.id_asignatura
    WHERE g.anio = 2
      AND LOWER(g.seccion) = 'a'
    ORDER BY a.nombre;
  `).all();

  console.log("📋 REGISTROS DEL GRADO 2 - SECCIÓN A");
  console.log(`Total de registros: ${resultados.length}`);
  console.table(resultados);

} catch (error) {
  console.error("❌ Error al consultar la base de datos:", error.message);
} finally {
  db.close();
}
