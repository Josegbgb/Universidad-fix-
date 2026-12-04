import { all, transaction } from "../src/db.js";
import { PeriodoModel } from "./periodoModel.js";
import { esOrientacion, literalDeNota, puntajeSql } from "../../shared/calificaciones.mjs";
import { materiasQueRepite } from "./cursadoModel.js";

// Selecciona una matrícula por alumno y año, priorizando su sección regular.
// Los cierres desactivan matrículas y conservan sus resultados por período.
const matriculas = `
  WITH relaciones AS (
    SELECT reg.id, reg.id_grado, reg.id_estudiante, reg.id_periodo, g.anio, UPPER(TRIM(g.seccion)) AS seccion, e.sexo,
           ep.estado,
           ROW_NUMBER() OVER (
             PARTITION BY reg.id_periodo, reg.id_estudiante
             ORDER BY (UPPER(TRIM(g.seccion)) = 'U'), reg.activo DESC, reg.id DESC
           ) AS orden
    FROM rel_estudiante_grado reg
    JOIN grados g ON g.id = reg.id_grado
    JOIN estudiantes e ON e.id = reg.id_estudiante
    JOIN periodos_escolares p ON p.id = reg.id_periodo
    LEFT JOIN estados_estudiante_periodo ep
      ON ep.id_estudiante = reg.id_estudiante AND ep.id_periodo = reg.id_periodo
    WHERE p.cerrado = 1 OR ep.estado IN ('aprobado', 'revision', 'pendiente', 'reprobado')
       OR (reg.activo = 1 AND reg.deleted_at IS NULL AND e.deleted_at IS NULL)
  ), matricula AS (
    SELECT * FROM relaciones WHERE orden = 1
  )
`;

export const obtenerEstadisticas = transaction(() => {
  // Género y estados usan la misma matrícula para respetar los filtros históricos.
  const grupos = all(`${matriculas}
    SELECT m.id_periodo, m.anio, m.seccion, COUNT(*) AS matriculados,
           COUNT(CASE WHEN m.sexo = 'F' THEN 1 END) AS femenino,
           COUNT(CASE WHEN m.sexo = 'M' THEN 1 END) AS masculino,
           COUNT(CASE WHEN m.estado = 'aprobado' THEN 1 END) AS aprobados,
           COUNT(CASE WHEN m.estado = 'reprobado' THEN 1 END) AS reprobados,
           COUNT(CASE WHEN m.estado = 'pendiente' THEN 1 END) AS aprobadosConPendientes,
           COUNT(CASE WHEN m.estado = 'revision' THEN 1 END) AS enRevision,
           SUM(CASE WHEN EXISTS (
             SELECT 1 FROM estudiante_asignatura_pendiente eap
             WHERE eap.id_estudiante = m.id_estudiante AND eap.id_periodo = m.id_periodo
               AND eap.aprobada = 0
               AND (
                 (eap.fase = 'revision' AND m.estado = 'pendiente')
                 OR (eap.fase <> 'revision' AND NOT EXISTS (
                   SELECT 1 FROM estudiante_asignatura_pendiente resuelta
                   WHERE resuelta.id_estudiante = eap.id_estudiante
                     AND resuelta.id_periodo = eap.id_periodo
                     AND resuelta.id_asignatura = eap.id_asignatura
                     AND resuelta.id_grado_origen = eap.id_grado_origen
                     AND resuelta.fase <> 'revision' AND resuelta.aprobada = 1
                 ))
               )
           ) THEN 1 ELSE 0 END) AS conPendientes
    FROM matricula m
    GROUP BY m.id_periodo, m.anio, m.seccion
    ORDER BY m.anio, m.seccion
  `);

  // Finalización agrupa por alumno y materia. IN cuenta por lapso y
  // participa como cero en la definitiva cuando también hay nota numérica.
  const materias = all(`${matriculas}, definitivas AS (
    SELECT m.id_periodo, m.anio, m.seccion, rga.id_asignatura,
           CASE WHEN COUNT(n.nota) > 0 THEN ROUND(AVG(${puntajeSql("n.nota")})) END AS nota,
           SUM(n.inasistente) AS inasistencias
    FROM matricula m
    JOIN notas n ON n.id_rel_estudiante_grado = m.id AND n.id_periodo = m.id_periodo
    JOIN rel_grado_asignatura rga ON rga.id = n.id_rel_grado_asignatura
    GROUP BY m.id, m.id_periodo, m.anio, m.seccion, rga.id_asignatura
  ), intentos AS (
    SELECT m.id_periodo, m.anio, m.seccion, eap.id_asignatura,
           eap.fase, CASE WHEN eap.nota_obtenida IS NOT NULL THEN ROUND(${puntajeSql("eap.nota_obtenida")}) END AS nota,
           eap.inasistente AS inasistencias,
           eap.revision_inicial
    FROM matricula m
    JOIN estudiante_asignatura_pendiente eap
      ON eap.id_estudiante = m.id_estudiante AND eap.id_periodo = m.id_periodo
  ), evaluaciones AS (
    SELECT id_periodo, anio, seccion, id_asignatura, 'finalizacion' AS fase,
           nota, inasistencias
    FROM definitivas
    UNION ALL
    SELECT id_periodo, anio, seccion, id_asignatura,
           CASE WHEN fase = 'revision' AND revision_inicial IS NOT NULL
                THEN 'revision_especial' ELSE fase END,
           CASE WHEN inasistencias = 0 THEN nota END, inasistencias
    FROM intentos
    UNION ALL
    -- La revisión especial guarda la nota original antes de reemplazarla.
    SELECT id_periodo, anio, seccion, id_asignatura, 'revision',
           CASE WHEN revision_inicial NOT IN ('IN', 'SIN_NOTA')
                THEN ROUND(${puntajeSql("revision_inicial")}) END,
           CASE WHEN revision_inicial = 'IN' THEN 1 ELSE 0 END
    FROM intentos
    WHERE fase = 'revision' AND revision_inicial IS NOT NULL
  )
  SELECT ev.id_periodo, ev.anio, ev.seccion, ev.fase, a.id AS id_asignatura, a.nombre,
         COALESCE(SUM(ev.nota), 0) AS suma, COUNT(ev.nota) AS evaluados,
         COUNT(CASE WHEN ev.nota >= 10 THEN 1 END) AS aprobados,
         SUM(ev.inasistencias) AS inasistencias,
         COUNT(CASE WHEN ev.nota IS NULL AND ev.inasistencias = 0 THEN 1 END) AS faltantes
  FROM evaluaciones ev
  JOIN asignaturas a ON a.id = ev.id_asignatura
  GROUP BY ev.id_periodo, ev.anio, ev.seccion, ev.fase, a.id, a.nombre
  ORDER BY a.nombre
  `);

  return { periodos: PeriodoModel.getAll(), grupos, materias };
});


// Umbrales de seguimiento del tablero. El estado oficial sigue viniendo del cierre.
const PROMEDIO_DESTACADO = 18;
const PROMEDIO_BAJO = 12;
const NOTA_APROBATORIA = 10;

export function obtenerRendimiento({ periodo, anio, seccion }) {
  const detalle = anio !== null && seccion !== null;

  // Los grados conservan sus asignaturas aunque el período opere en formato libre.
  // En históricos, el corte excluye materias agregadas después y se conservan las que tienen notas.
  const filas = all(`${matriculas}, seleccion AS (
    SELECT m.*, p.codigo_plan, p.cerrado,
           COALESCE(f.cerrada_at, CASE WHEN p.cerrado = 1 THEN DATETIME(p.fecha_fin, '+1 day') END) AS corte
    FROM matricula m
    JOIN periodos_escolares p ON p.id = m.id_periodo
    LEFT JOIN fases_periodo f ON f.id_periodo = p.id AND f.fase = 'finalizacion'
    WHERE m.id_periodo = @periodo AND (@anio IS NULL OR m.anio = @anio)
      AND (@seccion IS NULL OR m.seccion = @seccion)
  ), asignadas AS (
    SELECT s.id AS id_matricula, rga.id AS id_rel_asignatura
    FROM seleccion s
    JOIN rel_grado_asignatura rga ON rga.id_grado = s.id_grado
    WHERE (s.corte IS NULL AND rga.deleted_at IS NULL)
       OR (s.corte IS NOT NULL AND rga.created_at <= s.corte
           AND (rga.deleted_at IS NULL OR rga.deleted_at > s.corte))
    UNION
    SELECT s.id, n.id_rel_grado_asignatura
    FROM seleccion s
    JOIN notas n ON n.id_rel_estudiante_grado = s.id AND n.id_periodo = s.id_periodo
    JOIN rel_grado_asignatura rga ON rga.id = n.id_rel_grado_asignatura AND rga.id_grado = s.id_grado
  ), calificaciones AS (
    SELECT a.id_matricula, rga.id_asignatura,
           CASE WHEN COUNT(n.nota) > 0 THEN ROUND(AVG(${puntajeSql("n.nota")}))
                WHEN COUNT(n.id) > 0 THEN 'IN' END AS definitiva,
           COUNT(n.id) AS lapsosRegistrados,
           MAX(CASE WHEN l.numero = 1 THEN CASE WHEN n.inasistente = 1 THEN 'IN' ELSE n.nota END END) AS lapso1,
           MAX(CASE WHEN l.numero = 2 THEN CASE WHEN n.inasistente = 1 THEN 'IN' ELSE n.nota END END) AS lapso2,
           MAX(CASE WHEN l.numero = 3 THEN CASE WHEN n.inasistente = 1 THEN 'IN' ELSE n.nota END END) AS lapso3
    FROM asignadas a
    JOIN rel_grado_asignatura rga ON rga.id = a.id_rel_asignatura
    LEFT JOIN notas n ON n.id_rel_estudiante_grado = a.id_matricula
      AND n.id_rel_grado_asignatura = a.id_rel_asignatura AND n.id_periodo = @periodo
    LEFT JOIN lapsos l ON l.id = n.id_lapso
    GROUP BY a.id_matricula, rga.id_asignatura
  )
  SELECT s.id AS id_matricula, s.id_estudiante, e.nombre, e.apellido, e.cedula, s.anio, s.seccion, s.estado, s.cerrado,
         a.id AS id_asignatura, a.nombre AS asignatura, pea.orden,
         c.definitiva, c.lapsosRegistrados, c.lapso1, c.lapso2, c.lapso3
  FROM seleccion s
  JOIN estudiantes e ON e.id = s.id_estudiante
  LEFT JOIN calificaciones c ON c.id_matricula = s.id
  LEFT JOIN asignaturas a ON a.id = c.id_asignatura
  LEFT JOIN planes_estudio p ON p.codigo = s.codigo_plan
  LEFT JOIN plan_estudio_asignatura pea ON pea.id_plan = p.id AND pea.id_asignatura = a.id
  ORDER BY s.anio, s.seccion, e.apellido COLLATE NOCASE, e.nombre COLLATE NOCASE,
           pea.orden IS NULL, pea.orden, a.nombre COLLATE NOCASE, a.id
  `, { periodo, anio, seccion });

  const estudiantes = new Map();
  const asignaturas = new Map();
  const materiasRepitencia = new Map();
  for (const fila of filas) {
    let estudiante = estudiantes.get(fila.id_estudiante);
    if (!estudiante) {
      estudiante = {
        id: fila.id_estudiante,
        nombre: fila.nombre,
        apellido: fila.apellido,
        cedula: fila.cedula,
        anio: fila.anio,
        seccion: fila.seccion,
        estado: fila.estado,
        cerrado: fila.cerrado,
        notas: {},
        totalMaterias: 0,
        materiasConPromedio: 0,
        materiasBajo10: 0,
        lapsosRegistrados: 0,
        suma: 0,
      };
      estudiantes.set(estudiante.id, estudiante);
      materiasRepitencia.set(estudiante.id, materiasQueRepite(fila.id_matricula));
    }
    if (fila.id_asignatura === null) continue;
    const cursadas = materiasRepitencia.get(estudiante.id);
    if (detalle) asignaturas.set(fila.id_asignatura, { id: fila.id_asignatura, nombre: fila.asignatura, orden: fila.orden });
    if (cursadas && !cursadas.has(fila.id_asignatura)) {
      if (detalle) estudiante.notas[fila.id_asignatura] = { definitiva: "NC", lapsos: ["NC", "NC", "NC"] };
      continue;
    }
    estudiante.totalMaterias++;
    estudiante.lapsosRegistrados += fila.lapsosRegistrados;
    if (typeof fila.definitiva === "number") {
      estudiante.suma += fila.definitiva;
      estudiante.materiasConPromedio++;
      if (fila.definitiva < NOTA_APROBATORIA) estudiante.materiasBajo10++;
    }
    if (detalle) {
      const literal = esOrientacion(fila.asignatura);
      estudiante.notas[fila.id_asignatura] = {
        definitiva: literal ? literalDeNota(fila.definitiva) : fila.definitiva,
        lapsos: [fila.lapso1, fila.lapso2, fila.lapso3].map((nota) => literal ? literalDeNota(nota) : nota),
      };
    }
  }

  const grupos = new Map();
  const destacados = [];
  const bajos = [];
  const alumnos = [];
  for (const e of estudiantes.values()) {
    // La media de sección da el mismo peso a cada alumno con promedio.
    const promedio = e.materiasConPromedio ? e.suma / e.materiasConPromedio : null;
    const clave = `${e.anio}-${e.seccion}`;
    const grupo = grupos.get(clave) ?? {
      anio: e.anio, seccion: e.seccion, matriculados: 0, conPromedio: 0, suma: 0,
      enRiesgo: 0, reprobados: 0, lapsosRegistrados: 0, lapsosEsperados: 0,
    };
    grupo.matriculados++;
    grupo.lapsosRegistrados += e.lapsosRegistrados;
    grupo.lapsosEsperados += e.totalMaterias * 3;
    if (promedio !== null) {
      grupo.conPromedio++;
      grupo.suma += promedio;
    }
    if (e.estado === "reprobado") grupo.reprobados++;
    else if (!e.cerrado && (!e.estado || e.estado === "cursando" || e.estado === "revision")
             && e.materiasBajo10 > 0) grupo.enRiesgo++;
    grupos.set(clave, grupo);

    const ficha = {
      id: e.id, nombre: e.nombre, apellido: e.apellido, anio: e.anio, seccion: e.seccion,
      promedio, materiasConPromedio: e.materiasConPromedio, totalMaterias: e.totalMaterias,
    };
    if (detalle) {
      alumnos.push({ ...ficha, cedula: e.cedula, notas: e.notas });
    } else if (promedio !== null) {
      if (promedio >= PROMEDIO_DESTACADO) destacados.push(ficha);
      if (promedio < PROMEDIO_BAJO) bajos.push(ficha);
    }
  }

  const resumen = [...grupos.values()].map(({ suma, ...grupo }) => ({
    ...grupo, promedio: grupo.conPromedio ? suma / grupo.conPromedio : null,
  }));

  if (detalle) {
    const columnas = [...asignaturas.values()]
      .sort((a, b) => (a.orden ?? Infinity) - (b.orden ?? Infinity) || a.nombre.localeCompare(b.nombre, "es"))
      .map(({ id, nombre }) => ({ id, nombre }));
    return { vista: "seccion", grupos: resumen, asignaturas: columnas, alumnos };
  }
  return { vista: "resumen", grupos: resumen, destacados, bajos };
}
