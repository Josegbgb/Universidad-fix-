import { all, get, run, transaction } from "../src/db.js";

export class PlanEstudioModel {
  static getAll() {
    const planes = all(`SELECT * FROM planes_estudio ORDER BY codigo`);
    return planes.map((plan) => ({
      ...plan,
      asignaturas: this.getAsignaturas(plan.id),
    }));
  }

  static getActivo() {
    return get(`SELECT * FROM planes_estudio WHERE activo = 1 LIMIT 1`);
  }

  static getAsignaturas(id_plan) {
    return all(
      `SELECT a.id AS id_asignatura, a.nombre, pea.abreviatura
       FROM plan_estudio_asignatura pea
       INNER JOIN asignaturas a ON a.id = pea.id_asignatura
       WHERE pea.id_plan = ?
       ORDER BY pea.orden`,
      [id_plan],
    );
  }

  // Cambio: aplica el plan a la plantilla de todos los años (1 a 5) y lo habilita.
  static aplicarPlan(id_plan) {
    const plan = get(`SELECT * FROM planes_estudio WHERE id = ?`, [id_plan]);
    if (!plan) throw new Error("PLAN_NO_ENCONTRADO");

    const asignaturas = this.getAsignaturas(id_plan);
    if (asignaturas.length === 0) throw new Error("PLAN_SIN_ASIGNATURAS");

    const grados = all(
      `SELECT id FROM grados WHERE anio BETWEEN 1 AND 5 AND seccion <> 'U'`,
    );

    const aplicar = transaction(() => {
      run(`UPDATE planes_estudio SET activo = 0`);
      run(`UPDATE planes_estudio SET activo = 1 WHERE id = ?`, [id_plan]);
            // Cambio: el plan queda registrado en el período activo para los históricos.
      run(`UPDATE periodos_escolares SET codigo_plan = ? WHERE activo = 1`, [
        plan.codigo,
      ]);

      // Plantilla: se reemplaza por las asignaturas del plan en cada año
      run(`DELETE FROM anio_asignatura_template WHERE anio BETWEEN 1 AND 5`);
      for (let anio = 1; anio <= 5; anio += 1) {
        for (const asignatura of asignaturas) {
          run(
            `INSERT OR IGNORE INTO anio_asignatura_template (anio, id_asignatura)
             VALUES (?, ?)`,
            [anio, asignatura.id_asignatura],
          );
        }
      }

      // Grados existentes: solo se agregan las que falten, nunca se quita nada (hay notas)
      for (const grado of grados) {
        for (const asignatura of asignaturas) {
          const revivida = run(
            `UPDATE rel_grado_asignatura
             SET deleted_at = NULL
             WHERE id_grado = ? AND id_asignatura = ? AND deleted_at IS NOT NULL`,
            [grado.id, asignatura.id_asignatura],
          );
          if (revivida.changes === 0) {
            run(
              `INSERT OR IGNORE INTO rel_grado_asignatura (id_grado, id_asignatura)
               VALUES (?, ?)`,
              [grado.id, asignatura.id_asignatura],
            );
          }
        }
      }
    });

    aplicar();
    return { plan, anios: 5, grados: grados.length };
  }

  // Cambio: vuelve al formato libre (sin plan habilitado).
  static desactivar() {
    run(`UPDATE planes_estudio SET activo = 0`);
    run(`UPDATE periodos_escolares SET codigo_plan = NULL WHERE activo = 1`);
    return { desactivado: true };
  }
}