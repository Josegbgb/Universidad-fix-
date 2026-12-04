import { all, get, transaction } from "../src/db.js";
import { definitiva, esOrientacion, literalDeNota } from "../../shared/calificaciones.mjs";
import { separarDocumento } from "../../shared/documentos.mjs";
import { ProfesorNotaModel } from "./ProfesorNotasModel.js";

const LAPSOS = [1, 2, 3];
const MESES = ["pendiente_oct", "pendiente_dic", "pendiente_ene", "pendiente_jun"];
const ordenDocumento = new Intl.Collator("es-VE", { numeric: true, sensitivity: "base" });

function notasDelArea(estudiante, area) {
  const literal = esOrientacion(area.nombre);
  const registradas = estudiante.notas[area.id_rel_grado_asignatura];
  const lapsos = LAPSOS.map((lapso) => registradas?.[lapso] ?? null);
  // Una nota parcial aparece en su lapso. El boletín deja la definitiva pendiente hasta completar los tres.
  const final = lapsos.every((nota) => nota !== null) ? definitiva(lapsos, literal) : null;
  return { nombre: area.nombre, literal, notas: [...lapsos.map((nota) => literal ? literalDeNota(nota) : nota), final] };
}

function promedioDeColumna(areas, columna) {
  // Como en la sábana, el promedio general usa solo áreas numéricas con notas válidas.
  const notas = areas.filter((area) => !area.literal).map((area) => area.notas[columna]);
  const numeros = notas.filter((nota) => typeof nota === "number");
  return numeros.length ? Math.round(numeros.reduce((suma, nota) => suma + nota, 0) / numeros.length) : null;
}

function agruparPendientes(filas) {
  const estudiantes = new Map();
  for (const fila of filas) {
    if (!estudiantes.has(fila.id_estudiante)) estudiantes.set(fila.id_estudiante, new Map());
    const materias = estudiantes.get(fila.id_estudiante);
    // Los cuatro intentos de la misma materia y grado de origen ocupan una sola fila.
    const clave = fila.id_asignatura + "/" + fila.id_grado_origen;
    if (!materias.has(clave)) materias.set(clave, { nombre: fila.nombre, anioOrigen: fila.anio, notas: [null, null, null, null] });
    const nota = fila.inasistente ? "IN" : fila.nota_obtenida;
    materias.get(clave).notas[MESES.indexOf(fila.fase)] = esOrientacion(fila.nombre) ? literalDeNota(nota) : nota;
  }
  return estudiantes;
}

export class BoletinModel {
  static porSeccion(idGrado, idPeriodo, idEstudiante = null) {
    // Matrícula, calificaciones y orientador se leen desde una sola instantánea de SQLite.
    return transaction(() => {
      const periodo = get("SELECT activo, cerrado FROM periodos_escolares WHERE id = ?", [idPeriodo]);
      if (!periodo) return { error: "PERIODO_NO_ENCONTRADO" };
      if (periodo.cerrado || !periodo.activo) return { error: "PERIODO_SOLO_LECTURA" };

      const grado = get("SELECT anio, UPPER(seccion) AS seccion, activo FROM grados WHERE id = ? AND UPPER(seccion) <> 'U'", [idGrado]);
      if (!grado) return { error: "GRADO_NO_ENCONTRADO" };
      if (!grado.activo) return { error: "SECCION_DESHABILITADA" };

      const sabana = ProfesorNotaModel.getSabanaByGrado(idGrado, idPeriodo, { incluirRetiros: false });
      const matricula = sabana.estudiantes.map((estudiante) => {
        const documento = separarDocumento(estudiante.cedula);
        return { estudiante, numero: documento.numero.replace(/\./g, ""), tipo: documento.tipo };
      }).sort((a, b) => ordenDocumento.compare(a.numero, b.numero) || ordenDocumento.compare(a.tipo, b.tipo)
        || a.estudiante.id_estudiante - b.estudiante.id_estudiante);
      const seleccion = matricula.map(({ estudiante }, indice) => ({ estudiante, orden: indice + 1 }))
        .filter(({ estudiante }) => idEstudiante === null || estudiante.id_estudiante === idEstudiante);
      if (idEstudiante !== null && !seleccion.length) return { error: "ESTUDIANTE_NO_MATRICULADO" };

      const pendientes = agruparPendientes(all(
        `SELECT eap.id_estudiante, eap.id_asignatura, eap.id_grado_origen, a.nombre, g.anio,
                eap.nota_obtenida, eap.inasistente, eap.fase
         FROM estudiante_asignatura_pendiente eap
         JOIN asignaturas a ON a.id = eap.id_asignatura
         JOIN grados g ON g.id = eap.id_grado_origen
         WHERE eap.id_periodo = @periodo AND eap.fase IN ('pendiente_oct', 'pendiente_dic', 'pendiente_ene', 'pendiente_jun')
           AND (@estudiante IS NULL OR eap.id_estudiante = @estudiante)
           AND EXISTS (SELECT 1 FROM rel_estudiante_grado reg WHERE reg.id_periodo = eap.id_periodo
             AND reg.id_grado = @grado AND reg.id_estudiante = eap.id_estudiante AND reg.activo = 1 AND reg.deleted_at IS NULL)
         ORDER BY g.anio, a.nombre COLLATE NOCASE, eap.id_asignatura, eap.id_grado_origen`,
        { periodo: idPeriodo, grado: idGrado, estudiante: idEstudiante },
      ));
      return {
        periodo: sabana.periodo,
        anio: grado.anio,
        seccion: grado.seccion,
        orientador: sabana.orientador?.nombre ?? null,
        boletines: seleccion.map(({ estudiante, orden }) => {
          const areas = sabana.asignaturas.map((area) => notasDelArea(estudiante, area));
          return {
            id: estudiante.id_estudiante,
            orden,
            cedula: estudiante.cedula,
            nombre: estudiante.nombre,
            apellido: estudiante.apellido,
            areas: areas.map(({ nombre, notas }) => ({ nombre, notas })),
            promedios: [0, 1, 2, 3].map((columna) => promedioDeColumna(areas, columna)),
            pendientes: [...(pendientes.get(estudiante.id_estudiante)?.values() ?? [])],
          };
        }),
      };
    })();
  }
}
