import { Router } from "express";
import { PlanEstudioController } from "../controller/planEstudioController.js";

export const planEstudioRouter = Router();

planEstudioRouter.get("/", PlanEstudioController.getAll);
planEstudioRouter.get("/activo", PlanEstudioController.getActivo);
planEstudioRouter.patch("/desactivar", PlanEstudioController.desactivar);
planEstudioRouter.patch("/:id/aplicar", PlanEstudioController.aplicar);