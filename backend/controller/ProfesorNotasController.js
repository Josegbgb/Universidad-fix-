import { ProfesorNotaModel } from "../models/ProfesorNotasModel.js";
import { BoletinModel } from "../models/boletinModel.js";
import { TelegramService } from "../services/telegramService.js";

export class ProfesorDashboardController {
  static getMisAsignaciones(req, res) {
    try {
      const { correo } = req.params;
      if (!ProfesorDashboardController._puedeUsarCorreo(req, correo)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const data = ProfesorNotaModel.getAsignacionesByProfesor({
        correo,
      });

      res.json(data);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al obtener asignaciones" });
    }
  }

  static getAsignaciones(req, res) {
    try {
      const { id_profesor } = req.params; // o de params si no tienes auth

      const data = ProfesorNotaModel.getAsignaciones(id_profesor);

      res.json(data);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al obtener asignaciones" });
    }
  }

  static getNotasByAsignacion(req, res) {
    try {
      const { id_rel_grado_asignatura } = req.params;
      const { id_periodo } = req.query;
      // Cambio: se omiten logs de parametros sensibles de notas.
      if (
        !ProfesorDashboardController._puedeUsarAsignacion(
          req,
          Number(id_rel_grado_asignatura),
        )
      ) {
        return res.status(403).json({ error: "Forbidden" });
      }
      // Cambio: las lecturas de notas requieren periodo escolar explicito.
      const data = ProfesorNotaModel.getNotasByRelacion(
        id_rel_grado_asignatura,
        id_periodo ? Number(id_periodo) : undefined,
      );

      res.json(data);
    } catch (e) {
      console.error(e);
      if (e.message === "ID_PERIODO_REQUERIDO") {
        return res.status(400).json({ error: e.message });
      }
      res.status(500).json({ error: "Error al obtener notas" });
    }
  }

  static saveNota(req, res) {
    try {
      const {
        id_rel_estudiante_grado,
        id_rel_grado_asignatura,
        id_lapso,
        nota,
      } = req.body;

      if (
        !ProfesorDashboardController._puedeUsarAsignacion(
          req,
          Number(id_rel_grado_asignatura),
        )
      ) {
        return res.status(403).json({ error: "Forbidden" });
      }

      ProfesorNotaModel.saveNota({
        id_rel_estudiante_grado,
        id_rel_grado_asignatura,
        id_lapso,
        nota,
      });

      // Cambio: avisa carga/actualizacion de calificacion sin bloquear el guardado.
      void TelegramService.notificarCargaNota({
        id_rel_estudiante_grado,
        id_rel_grado_asignatura,
        id_lapso,
        nota,
      });

      res.json({ ok: true });
    } catch (e) {
      if (["PERIODO_CERRADO", "ASIGNATURA_NO_CURSADA", "MATRICULA_RETIRADA"].includes(e.message)) {
        return res.status(409).json({ error: e.message });
      }
      if (e.message === "NOTA_INVALIDA") return res.status(400).json({ error: e.message });
      console.error(e);
      if (e.message === "REL_ESTUDIANTE_GRADO_NO_ENCONTRADA") {
        return res.status(400).json({ error: e.message });
      }
      if (e.message === "ASIGNACION_NO_CORRESPONDE_AL_GRADO") {
        return res.status(400).json({ error: e.message });
      }
      res.status(500).json({ error: "Error al guardar nota" });
    }
  }

  static async getNotasByGrado(req, res) {
    try {
      const { id_grado } = req.params;
      const { id_periodo } = req.query;

      // Cambio: el grado se consulta dentro de un periodo especifico.
      const raw = await ProfesorNotaModel.getNotasByGrado(
        id_grado,
        id_periodo ? Number(id_periodo) : undefined,
      );

      const resultado = {};

      raw.forEach((r) => {
        if (!resultado[r.id_estudiante]) {
          resultado[r.id_estudiante] = {
            id_estudiante: r.id_estudiante,
            nombre: r.nombre,
            apellido: r.apellido,
            id_rel_estudiante_grado: r.id_rel_estudiante_grado,
            asignaturas: {},
          };
        }

        const est = resultado[r.id_estudiante];

        if (!est.asignaturas[r.id_rel_grado_asignatura]) {
          est.asignaturas[r.id_rel_grado_asignatura] = {
            id_rel_grado_asignatura: r.id_rel_grado_asignatura,
            nombre: r.asignatura,
            notas: {},
          };
        }

        est.asignaturas[r.id_rel_grado_asignatura].notas[r.lapso] = r.nota;
      });

      // 🔥 convertir a array
      const final = Object.values(resultado).map((est) => ({
        ...est,
        asignaturas: Object.values(est.asignaturas),
      }));

      res.json(final);
    } catch (e) {
      console.error(e);
      if (e.message === "ID_PERIODO_REQUERIDO") {
        return res.status(400).json({ error: e.message });
      }
      res.status(500).json({ error: "Error al obtener notas del grado" });
    }
  }

  static getSabanaByGrado(req, res) {
    // El grado identifica el año y la sección. El período delimita la matrícula y sus notas.
    const grado = Number(req.params.id_grado);
    const periodo = Number(req.query.id_periodo);
    if (![grado, periodo].every((id) => Number.isSafeInteger(id) && id > 0)) {
      return res.status(400).json({ error: "Grado o período inválido" });
    }

    try {
      const sabana = ProfesorNotaModel.getSabanaByGrado(grado, periodo);
      if (!sabana) return res.status(404).json({ error: "PERIODO_NO_ENCONTRADO" });
      return res.json(sabana);
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: "Error al obtener la sábana del grado" });
    }
  }

  static getBoletines(req, res) {
    const grado = Number(req.params.id_grado);
    const periodo = Number(req.query.id_periodo);
    const estudiante = req.query.id_estudiante === undefined ? null : Number(req.query.id_estudiante);
    const ids = estudiante === null ? [grado, periodo] : [grado, periodo, estudiante];
    if (!ids.every((id) => Number.isSafeInteger(id) && id > 0)) {
      return res.status(400).json({ error: "Grado, período o estudiante inválido." });
    }
    const resultado = BoletinModel.porSeccion(grado, periodo, estudiante);
    switch (resultado.error) {
      case "PERIODO_SOLO_LECTURA":
      case "SECCION_DESHABILITADA":
        return res.status(409).json({ error: "Los boletines se generan en una sección habilitada del período abierto." });
      case "ESTUDIANTE_NO_MATRICULADO":
        return res.status(404).json({ error: "El estudiante ya no está matriculado en esta sección." });
      case "PERIODO_NO_ENCONTRADO":
      case "GRADO_NO_ENCONTRADO":
        return res.status(404).json({ error: "No se encontró el grado o período escolar." });
      default:
        return res.set("Cache-Control", "no-store").json(resultado);
    }
  }

  static getOrientador(req, res) {
    const grado = Number(req.params.id_grado);
    const periodo = Number(req.query.id_periodo);
    if (![grado, periodo].every((id) => Number.isSafeInteger(id) && id > 0)) {
      return res.status(400).json({ error: "Grado o período inválido." });
    }
    return res.json({ orientador: ProfesorNotaModel.getOrientador(grado, periodo) });
  }

  static asignarOrientador(req, res) {
    const grado = Number(req.params.id_grado);
    const periodo = Number(req.query.id_periodo);
    const profesor = req.body?.id_profesor;
    if (![grado, periodo, profesor].every((id) => Number.isSafeInteger(id) && id > 0)) {
      return res.status(400).json({ error: "Datos de la asignación inválidos." });
    }
    try {
      return res.json({ ok: true, orientador: ProfesorNotaModel.asignarOrientador(grado, periodo, profesor) });
    } catch (error) {
      if (error.message === "PERIODO_CERRADO") return res.status(409).json({ error: "El período es de solo lectura." });
      if (error.message === "PROFESOR_NO_ENCONTRADO" || error.message === "GRADO_NO_ENCONTRADO") {
        return res.status(404).json({ error: "El profesor o el grado ya no está disponible." });
      }
      return res.status(500).json({ error: "No se pudo guardar el orientador." });
    }
  }

  static _puedeUsarCorreo(req, correo) {
    if (req.user?.role === "admin") return true;

    // Cambio: el profesor solo puede consultar sus propias asignaciones.
    const profesor = ProfesorNotaModel.getProfesorByUserId(req.user?.id);
    return Boolean(profesor && profesor.correo === correo);
  }

  static _puedeUsarAsignacion(req, id_rel_grado_asignatura) {
    if (req.user?.role === "admin") return true;

    return ProfesorNotaModel.profesorTieneAsignacion({
      userId: req.user?.id,
      id_rel_grado_asignatura,
    });
  }
}
