import { Router } from "express";
import { TelegramController } from "../controller/telegramController.js";
import { authenticate, authorize } from "../src/middleware/auth.js";

export const telegramRouter = Router();
const usuarios = [authenticate, authorize(["admin", "profesor", "estudiante"])];
const admin = [authenticate, authorize(["admin"]), TelegramController.requiereAdminActivo];

// Cambio: endpoints protegidos para vincular la cuenta propia con Telegram.
telegramRouter.get(
  "/vinculacion",
  ...usuarios,
  TelegramController.getEstadoVinculacion,
);

telegramRouter.post(
  "/vinculacion/codigo",
  ...usuarios,
  TelegramController.generarCodigoVinculacion,
);
telegramRouter.delete("/vinculacion", ...usuarios, TelegramController.desvincularPropio);

telegramRouter.post(
  "/representantes/:id_representante/codigo",
  ...admin,
  TelegramController.generarCodigoRepresentante,
);

// Cambio: accion manual administrativa para avisar notas pendientes.
telegramRouter.post(
  "/recordatorios/notas-pendientes",
  ...admin,
  TelegramController.enviarRecordatorioNotasPendientes,
);
telegramRouter.get("/comunicacion", ...admin, TelegramController.getComunicacion);
telegramRouter.post("/disponibilidad/verificar", ...admin, TelegramController.comprobarBot);
telegramRouter.put("/plantillas/:evento", ...admin, TelegramController.guardarPlantilla);
telegramRouter.post("/usuarios/:id_usuario/codigo", ...admin, TelegramController.generarCodigoUsuario);
telegramRouter.delete("/usuarios/:id_usuario/vinculacion", ...admin, TelegramController.desvincularUsuario);
telegramRouter.get("/recordatorios/notas-pendientes/preview", ...admin, TelegramController.previsualizarRecordatorio);
telegramRouter.post("/avisos", ...admin, TelegramController.enviarAvisoLibre);
telegramRouter.get("/despachos", ...admin, TelegramController.getDespachos);
