import { all, get } from "../src/db.js";

// El origen de la pendiente se conserva para volver a ofertarla en el año que se repite.
export function aplazadasEnJunio(id_estudiante, id_periodo) {
  return all(
    `SELECT eap.id_asignatura, eap.id_grado_origen
     FROM estudiante_asignatura_pendiente eap
     JOIN fases_periodo f ON f.id_periodo = eap.id_periodo AND f.fase = eap.fase
     WHERE eap.id_estudiante = ? AND eap.id_periodo = ?
       AND f.fase = 'pendiente_jun' AND f.abierta = 0 AND f.cerrada_at IS NOT NULL
       AND eap.aprobada = 0`,
    [id_estudiante, id_periodo],
  );
}

export function hayPendientesPorCerrar(id_periodo) {
  return Boolean(get(
    `SELECT 1 FROM estudiante_asignatura_pendiente eap
     JOIN fases_periodo f ON f.id_periodo = eap.id_periodo AND f.fase = eap.fase
     WHERE eap.id_periodo = ? AND eap.fase LIKE 'pendiente_%'
       AND f.abierta = 1
     LIMIT 1`,
    [id_periodo],
  ));
}

export function materiasAplazadasEnRevision(id_estudiante, id_periodo) {
  return all(
    `SELECT DISTINCT id_asignatura FROM estudiante_asignatura_pendiente
     WHERE id_estudiante = ? AND id_periodo = ? AND fase = 'revision'
       AND aprobada = 0`,
    [id_estudiante, id_periodo],
  ).map((materia) => materia.id_asignatura);
}

export function hayRevisionSinNota(id_periodo) {
  const filas = all(
    `SELECT DISTINCT id_estudiante FROM estudiante_asignatura_pendiente
     WHERE id_periodo = ? AND fase = 'revision'
       AND nota_obtenida IS NULL AND inasistente = 0`,
    [id_periodo],
  );
  return filas.some(({ id_estudiante }) => !aplazadasEnJunio(id_estudiante, id_periodo).length);
}

// NC se reconstruye desde el resultado anterior y también funciona en matrículas ya generadas.
export function materiasQueRepite(id_matricula) {
  const anterior = get(
    `SELECT actual.id_estudiante, previo.id AS id_periodo
     FROM rel_estudiante_grado actual
     JOIN grados g ON g.id = actual.id_grado
     JOIN periodos_escolares p ON p.id = actual.id_periodo
     JOIN periodos_escolares previo ON previo.cerrado = 1 AND previo.nombre = PRINTF(
       '%04d-%04d', CAST(SUBSTR(p.nombre, 1, 4) AS INTEGER) - 1,
       CAST(SUBSTR(p.nombre, 6, 4) AS INTEGER) - 1
     )
     JOIN estados_estudiante_periodo ep ON ep.id_estudiante = actual.id_estudiante
       AND ep.id_periodo = previo.id AND ep.estado = 'reprobado'
     JOIN grados gp ON gp.id = ep.id_grado AND gp.anio = g.anio
     WHERE actual.id = ?`,
    [id_matricula],
  );
  if (!anterior || aplazadasEnJunio(anterior.id_estudiante, anterior.id_periodo).length) return null;
  const materias = materiasAplazadasEnRevision(anterior.id_estudiante, anterior.id_periodo);
  return materias.length >= 3 ? new Set(materias) : null;
}
