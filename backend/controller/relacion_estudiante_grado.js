import { id } from "zod/locales";
import { RelacionEstudianteGradoModel } from "../models/relacion_estudiante_grado.js";
import {
  validarRelacionEstudianteGrado,
  validarParcialRelacionEstudianteGrado,
} from "../schemas/rel_estudiantes_grados.js";

export class RelacionEstudianteGradoController {
  static async getAll(req, res) {
    if (req.query.id_grado !== undefined || req.query.id_periodo !== undefined) {
      const idGrado = Number(req.query.id_grado);
      const idPeriodo = Number(req.query.id_periodo);
      if (![idGrado, idPeriodo].every((valor) => Number.isSafeInteger(valor) && valor > 0)) {
        return res.status(400).json({ error: "GRADO_O_PERIODO_INVALIDO" });
      }
      return res.json(RelacionEstudianteGradoModel.getMatriculaPorGrado(idGrado, idPeriodo));
    }
    const { anio } = req.query;
    const { seccion } = req.query;
    const filtrado = {};
    if (anio !== undefined) filtrado.anio = Number(anio);
    if (seccion !== undefined) filtrado.seccion = seccion;
    const relacionEstudianteGrado = await RelacionEstudianteGradoModel.getAll({
      filtrado,
    });
    return res.json(relacionEstudianteGrado);
  }

  static async createRelacion(req, res) {
    try {
      const { id_estudiante, id_grado } = req.body;
      console.log(id_estudiante, id_grado);
      if (!id_estudiante || !id_grado) {
        return res.status(400).json({ error: "Faltan datos requeridos" });
      }
      // Cambio: reporta claramente cuando no hay periodo activo.
      const relacion = await RelacionEstudianteGradoModel.createRelacion({
        id_estudiante,
        id_grado,
      });
      return res.status(201).json(relacion);
    } catch (error) {
      if (error.message === "NO_PERIODO_ACTIVO") {
        return res.status(400).json({
          error: "NO_PERIODO_ACTIVO",
          mensaje: "Debe existir un periodo escolar activo.",
        });
      }
      return res.status(500).json({ error: error.message });
    }
  }

  static async deleteRelacion(req, res) {
    const { id_estudiante } = req.params;
    const lapso = req.query.lapso === undefined ? null : Number(req.query.lapso);
    const id_grado = req.query.id_grado === undefined ? null : Number(req.query.id_grado);
    const id_periodo = req.query.id_periodo === undefined ? null : Number(req.query.id_periodo);
    if ((lapso !== null && ![1, 2, 3].includes(lapso)) ||
        [id_grado, id_periodo].some((id) => id !== null && (!Number.isSafeInteger(id) || id < 1))) {
      return res.status(400).json({ message: "Grado, período o lapso de retiro inválido." });
    }
    const eliminarRelacion = await RelacionEstudianteGradoModel.deleteRelacion({
      id_estudiante: Number(id_estudiante),
      id_grado,
      id_periodo,
      lapso,
    });
    if (!eliminarRelacion) {
      return res.status(404).json({ error: "id_estudiante incorrecta" });
    }
    return res
      .status(200)
      .json({ message: "Relación eliminada correctamente" });
  }

  static async updateRelacion(req, res) {
    const result = validarParcialRelacionEstudianteGrado(req.body);
    const { id } = req.params;
    if (!result.success) {
      return res.status(400).json(result.error);
    }

    try {
      const relacionActualizada =
        await RelacionEstudianteGradoModel.updateRelacion({
          id: Number(id),
          input: result.data,
          preservarNotas: req.body.preservarNotas ?? false,
        });
      if (relacionActualizada === false) {
        return res.status(404).json({ error: "ID no encontrado" });
      }
      return res.json(relacionActualizada);
    } catch (error) {
      return res.status(409).json({ message: error.message });
    }
  }
}
