import { PlanEstudioModel } from "../models/planEstudioModel.js";
import { jsonResponse } from "../lib/jsonResponse.js";

const ERRORES_400 = ["PLAN_NO_ENCONTRADO", "PLAN_SIN_ASIGNATURAS"];

export class PlanEstudioController {
  static getAll(req, res) {
    try {
      return res.json(jsonResponse(200, PlanEstudioModel.getAll()));
    } catch (error) {
      return PlanEstudioController._error(res, error);
    }
  }

  static getActivo(req, res) {
    try {
      const data = PlanEstudioModel.getActivo();
      return res.json(jsonResponse(200, data ?? {}));
    } catch (error) {
      return PlanEstudioController._error(res, error);
    }
  }

  static aplicar(req, res) {
    try {
      const data = PlanEstudioModel.aplicarPlan(Number(req.params.id));
      return res.json(jsonResponse(200, data));
    } catch (error) {
      return PlanEstudioController._error(res, error);
    }
  }

  static desactivar(req, res) {
    try {
      return res.json(jsonResponse(200, PlanEstudioModel.desactivar()));
    } catch (error) {
      return PlanEstudioController._error(res, error);
    }
  }

  static _error(res, error) {
    const status = ERRORES_400.includes(error.message) ? 400 : 500;
    return res
      .status(status)
      .json(jsonResponse(status, { error: error.message }));
  }
}