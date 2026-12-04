import { all, run, get } from "../src/db.js";
import { RelacionEstudianteGradoModel } from "./relacion_estudiante_grado.js";
import { materiasQueRepite } from "./cursadoModel.js";
import { esOrientacion, leerNota, notaLapso } from "../../shared/calificaciones.mjs";

function marcarNoCursadas(filas) {
  const repitentes = new Map();
  for (const fila of filas) {
    const id = fila.id_rel_estudiante_grado;
    if (!repitentes.has(id)) repitentes.set(id, materiasQueRepite(id));
    const materias = repitentes.get(id);
    fila.nota = materias && !materias.has(fila.id_asignatura) ? "NC" : notaLapso(fila.nota);
  }
  return filas;
}

export class ProfesorNotaModel {
  static getProfesorByUserId(userId) {
    // Cambio: enlaza el token JWT con el perfil real del profesor.
    return get(
      `SELECT id, correo
       FROM profesores
       WHERE id_usuario = ? AND deleted_at IS NULL`,
      [userId],
    );
  }

  static profesorTieneAsignacion({ userId, id_rel_grado_asignatura }) {
    // Cambio: valida que la asignacion pertenezca al profesor autenticado.
    const row = get(
      `SELECT 1 AS permitido
       FROM profesores p
       INNER JOIN rel_asignatura_profesor rap ON rap.id_profesor = p.id
       WHERE p.id_usuario = ?
         AND rap.id_rel_grado_asignatura = ?
         AND p.deleted_at IS NULL
         AND rap.deleted_at IS NULL
       LIMIT 1`,
      [userId, id_rel_grado_asignatura],
    );

    return Boolean(row);
  }

  static getAsignacionesByProfesor({ correo }) {
    const sql = `
      SELECT 
        rga.id as id_rel_grado_asignatura,
        a.nombre as asignatura,
        g.anio,
        g.seccion
      FROM profesores p
      INNER JOIN rel_asignatura_profesor rap 
        ON rap.id_profesor = p.id
      INNER JOIN rel_grado_asignatura rga 
        ON rga.id = rap.id_rel_grado_asignatura
      INNER JOIN grados g 
        ON g.id = rga.id_grado
      INNER JOIN asignaturas a 
        ON a.id = rga.id_asignatura
      WHERE p.correo = ?
        AND rap.deleted_at IS NULL
    `;
    return all(sql, [correo]);
  }

  static getAsignaciones(id_profesor) {
    const sql = `
      SELECT 
        rga.id as id_rel_grado_asignatura,
        a.nombre as asignatura,
        g.anio,
        g.seccion
      FROM rel_asignatura_profesor rap
      INNER JOIN rel_grado_asignatura rga 
        ON rga.id = rap.id_rel_grado_asignatura
      INNER JOIN asignaturas a 
        ON a.id = rga.id_asignatura
      INNER JOIN grados g 
        ON g.id = rga.id_grado
      WHERE rap.id_profesor = ?
        AND rap.deleted_at IS NULL
    `;
    return all(sql, [id_profesor]);
  }

  static getNotasByRelacion(id_rel_grado_asignatura, id_periodo) {
    // id_periodo es requerido para no mezclar notas de distintos años
    if (!id_periodo) throw new Error("ID_PERIODO_REQUERIDO");

    const sql = `
      SELECT 
        e.id as id_estudiante,
        e.nombre,
        e.apellido,
        e.cedula,
        e.telefono,
        a.id AS id_asignatura,
        a.nombre AS asignatura,
        l.numero as lapso,
        CASE WHEN n.inasistente = 1 THEN 'IN' ELSE n.nota END AS nota,
        reg.id as id_rel_estudiante_grado
      FROM rel_estudiante_grado reg
      INNER JOIN estudiantes e 
        ON e.id = reg.id_estudiante
      INNER JOIN rel_grado_asignatura rga
        ON rga.id = ?
      INNER JOIN asignaturas a ON a.id = rga.id_asignatura
      INNER JOIN periodos_escolares p ON p.id = reg.id_periodo
      INNER JOIN lapsos l
      LEFT JOIN notas n 
        ON n.id_rel_estudiante_grado = reg.id
        AND n.id_rel_grado_asignatura = rga.id
        AND n.id_lapso = l.id
        AND n.id_periodo = ?
      WHERE reg.id_grado = rga.id_grado
        AND reg.id_periodo = ?
        AND (p.cerrado = 1 OR (reg.activo = 1 AND reg.deleted_at IS NULL AND e.deleted_at IS NULL))
    `;
    // Cambio: notas y relacion deben pertenecer al mismo periodo.
    return marcarNoCursadas(all(sql, [id_rel_grado_asignatura, id_periodo, id_periodo]));
  }

  // ✅ ACTUALIZADO: ahora requiere id_periodo
  static saveNota({
    id_rel_estudiante_grado,
    id_rel_grado_asignatura,
    id_lapso,
    nota,
  }) {
    // Cambio: la nota hereda el periodo desde la relacion estudiante-grado.
    const rel = get(
      `SELECT reg.id_periodo, reg.id_grado, reg.lapso_retiro, rga.id_grado AS id_grado_asignatura,
              a.id AS id_asignatura, a.nombre AS asignatura
       FROM rel_estudiante_grado reg
       INNER JOIN rel_grado_asignatura rga ON rga.id = ?
       INNER JOIN asignaturas a ON a.id = rga.id_asignatura
       WHERE reg.id = ?`,
      [id_rel_grado_asignatura, id_rel_estudiante_grado],
    );
    if (!rel) throw new Error("REL_ESTUDIANTE_GRADO_NO_ENCONTRADA");
    if (rel.id_grado !== rel.id_grado_asignatura) {
      throw new Error("ASIGNACION_NO_CORRESPONDE_AL_GRADO");
    }

    const materias = materiasQueRepite(id_rel_estudiante_grado);
    if (materias && !materias.has(rel.id_asignatura)) throw new Error("ASIGNATURA_NO_CURSADA");
    if (rel.lapso_retiro !== null) throw new Error("MATRICULA_RETIRADA");
    const valor = leerNota(nota, esOrientacion(rel.asignatura), true);
    if (valor === null) throw new Error("NOTA_INVALIDA");
    const esIN = valor === "IN";

    // La misma escritura confirma que el período sigue abierto, incluso desde una pestaña antigua.
    const resultado = run(
      `INSERT INTO notas (id_rel_estudiante_grado, id_rel_grado_asignatura, id_lapso, nota, inasistente, id_periodo)
       SELECT ?, ?, ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM periodos_escolares WHERE id = ? AND cerrado = 0)
       ON CONFLICT(id_rel_estudiante_grado, id_rel_grado_asignatura, id_lapso)
       DO UPDATE SET nota = excluded.nota,
                     inasistente = excluded.inasistente,
                     id_periodo = excluded.id_periodo`,
      [
        id_rel_estudiante_grado,
        id_rel_grado_asignatura,
        id_lapso,
        esIN ? null : valor,
        esIN ? 1 : 0,
        rel.id_periodo,
        rel.id_periodo,
      ],
    );
    if (resultado.changes === 0) throw new Error("PERIODO_CERRADO");
    return resultado;
  }

  // ✅ ACTUALIZADO: filtra por id_periodo para no mezclar años
  static getNotasByGrado(id_grado, id_periodo) {
    if (!id_periodo) throw new Error("ID_PERIODO_REQUERIDO");

    const sql = `
      SELECT 
        e.id as id_estudiante,
        e.nombre,
        e.apellido,
        reg.id as id_rel_estudiante_grado,
        rga.id as id_rel_grado_asignatura,
        a.id AS id_asignatura,
        a.nombre as asignatura,
        l.numero as lapso,
        CASE WHEN n.inasistente = 1 THEN 'IN' ELSE n.nota END AS nota
      FROM rel_estudiante_grado reg
      INNER JOIN estudiantes e 
        ON e.id = reg.id_estudiante
      INNER JOIN grados g
        ON g.id = reg.id_grado
      INNER JOIN rel_grado_asignatura rga
        ON rga.id_grado = g.id
        AND rga.deleted_at IS NULL
      INNER JOIN asignaturas a
        ON a.id = rga.id_asignatura
      INNER JOIN lapsos l
      LEFT JOIN notas n
        ON n.id_rel_estudiante_grado = reg.id
        AND n.id_rel_grado_asignatura = rga.id
        AND n.id_lapso = l.id
        AND n.id_periodo = ?
      WHERE g.id = ?
        AND reg.id_periodo = ?
      ORDER BY e.id, rga.id, l.numero
    `;
    // Cambio: permite revisar notas historicas de relaciones ya cerradas.
    return marcarNoCursadas(all(sql, [id_periodo, id_grado, id_periodo]));
  }

  static getSabanaByGrado(id_grado, id_periodo, { incluirRetiros = true } = {}) {
    const periodo = get(
      `SELECT p.nombre, p.activo, p.cerrado, p.codigo_plan,
              CASE WHEN p.cerrado = 1 THEN COALESCE(
                f.cerrada_at, DATETIME(p.fecha_fin, '+1 day')
              ) END AS corte
       FROM periodos_escolares p
       LEFT JOIN fases_periodo f ON f.id_periodo = p.id AND f.fase = 'finalizacion'
       WHERE p.id = ?`,
      [id_periodo],
    );
    if (!periodo) return null;

    // El corte reconstruye el pensum y los docentes vigentes al cierre cuando hay fechas.
    // Las materias con notas del período se conservan aunque se hayan deshabilitado después.
    const asignaturas = new Map();
    const areas = all(
      `SELECT rga.id AS id_rel_grado_asignatura, a.id AS id_asignatura, a.nombre,
              p.nombre || ' ' || p.apellido AS docente
       FROM rel_grado_asignatura rga
       JOIN asignaturas a ON a.id = rga.id_asignatura
       LEFT JOIN planes_estudio pe ON pe.codigo = @plan
       LEFT JOIN plan_estudio_asignatura pea ON pea.id_plan = pe.id AND pea.id_asignatura = a.id
       LEFT JOIN rel_asignatura_profesor rap
         ON rap.id_rel_grado_asignatura = rga.id AND (
           (@corte IS NULL AND rap.deleted_at IS NULL)
           OR (rap.created_at <= @corte AND (rap.deleted_at IS NULL OR rap.deleted_at > @corte))
         )
       LEFT JOIN profesores p ON p.id = rap.id_profesor
         AND (p.deleted_at IS NULL OR p.deleted_at > @corte)
       WHERE rga.id_grado = @grado AND (
         (@corte IS NULL AND rga.deleted_at IS NULL)
         OR (rga.created_at <= @corte AND (rga.deleted_at IS NULL OR rga.deleted_at > @corte))
         OR (@cerrado = 1 AND EXISTS (
           SELECT 1 FROM notas n
           WHERE n.id_rel_grado_asignatura = rga.id AND n.id_periodo = @periodo
         ))
       )
       ORDER BY pea.orden IS NULL, pea.orden, rga.id, p.apellido, p.nombre`,
      { grado: id_grado, periodo: id_periodo, corte: periodo.corte, cerrado: periodo.cerrado, plan: periodo.codigo_plan },
    );
    for (const { id_rel_grado_asignatura, id_asignatura, nombre, docente } of areas) {
      if (!asignaturas.has(id_rel_grado_asignatura)) {
        asignaturas.set(id_rel_grado_asignatura, {
          id_rel_grado_asignatura, id_asignatura, nombre, docentes: [],
        });
      }
      if (docente) asignaturas.get(id_rel_grado_asignatura).docentes.push(docente);
    }

    const matriculas = RelacionEstudianteGradoModel.getMatriculaPorGrado(id_grado, id_periodo, incluirRetiros);
    const estudiantes = new Map(matriculas.map(({ id, id_estudiante, cedula, nombre, apellido, lapso_retiro }) => [
      id, { id_rel_estudiante_grado: id, id_estudiante, cedula, nombre, apellido, lapsoRetiro: lapso_retiro, notas: {} },
    ]));
    // Asociar por ID de matrícula conserva las notas de la inscripción seleccionada.
    // Cada nota presente queda indexada por relación de materia y número de lapso.
    if (estudiantes.size && asignaturas.size) {
      const calificaciones = all(
        `SELECT n.id_rel_estudiante_grado, n.id_rel_grado_asignatura, l.numero AS lapso,
                CASE WHEN n.inasistente = 1 THEN 'IN' ELSE n.nota END AS nota
         FROM notas n
         JOIN lapsos l ON l.id = n.id_lapso
         JOIN rel_estudiante_grado reg ON reg.id = n.id_rel_estudiante_grado
         WHERE n.id_periodo = ? AND reg.id_grado = ?`,
        [id_periodo, id_grado],
      );
      for (const fila of calificaciones) {
        const estudiante = estudiantes.get(fila.id_rel_estudiante_grado);
        if (!estudiante || fila.nota === null || !asignaturas.has(fila.id_rel_grado_asignatura)) continue;
        const notas = (estudiante.notas[fila.id_rel_grado_asignatura] ??= {});
        notas[fila.lapso] = notaLapso(fila.nota);
      }
    }

    // NC tiene prioridad incluso sobre notas antiguas cargadas antes de aplicar la repitencia.
    const lapsos = all("SELECT numero FROM lapsos");
    for (const [id, estudiante] of estudiantes) {
      const materias = materiasQueRepite(id);
      if (!materias) continue;
      for (const area of asignaturas.values()) {
        if (!materias.has(area.id_asignatura)) {
          estudiante.notas[area.id_rel_grado_asignatura] = Object.fromEntries(lapsos.map(({ numero }) => [numero, "NC"]));
        }
      }
    }

    const orientador = this.getOrientador(id_grado, id_periodo);
    const retiros = all(
      `WITH retirados AS (
         SELECT id_estudiante, lapso_retiro FROM rel_estudiante_grado
         WHERE id_grado = ? AND id_periodo = ? AND lapso_retiro IS NOT NULL AND activo = 0
       )
       SELECT lapso_retiro, COUNT(DISTINCT id_estudiante) AS total FROM retirados GROUP BY lapso_retiro
       UNION ALL SELECT 4, COUNT(DISTINCT id_estudiante) FROM retirados`,
      [id_grado, id_periodo],
    );
    return {
      periodo: periodo.nombre,
      orientador,
      retirosPorLapso: Object.fromEntries(retiros.map(({ lapso_retiro, total }) => [lapso_retiro, total])),
      soloLectura: Boolean(periodo.cerrado || !periodo.activo),
      asignaturas: [...asignaturas.values()],
      estudiantes: [...estudiantes.values()],
    };
  }

  // Ambas vistas consultan la misma asignación por sección y período, incluso en el historial.
  static getOrientador(id_grado, id_periodo) {
    return get(
      `SELECT p.id, p.nombre || ' ' || p.apellido AS nombre
       FROM orientador_grado_periodo o JOIN profesores p ON p.id = o.id_profesor
       WHERE o.id_grado = ? AND o.id_periodo = ?`,
      [id_grado, id_periodo],
    ) ?? null;
  }

  static asignarOrientador(id_grado, id_periodo, id_profesor) {
    const periodo = get("SELECT activo, cerrado FROM periodos_escolares WHERE id = ?", [id_periodo]);
    if (!periodo?.activo || periodo.cerrado) throw new Error("PERIODO_CERRADO");
    const grado = get("SELECT id FROM grados WHERE id = ? AND UPPER(seccion) <> 'U'", [id_grado]);
    if (!grado) throw new Error("GRADO_NO_ENCONTRADO");
    const profesor = get("SELECT id FROM profesores WHERE id = ? AND deleted_at IS NULL", [id_profesor]);
    if (!profesor) throw new Error("PROFESOR_NO_ENCONTRADO");
    run(
      `INSERT INTO orientador_grado_periodo (id_grado, id_periodo, id_profesor) VALUES (?, ?, ?)
       ON CONFLICT(id_grado, id_periodo) DO UPDATE SET id_profesor = excluded.id_profesor`,
      [id_grado, id_periodo, id_profesor],
    );
    return this.getOrientador(id_grado, id_periodo);
  }
}
