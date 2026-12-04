import { jsonResponse } from "../lib/jsonResponse.js";
import { ComunicacionModel } from "../models/comunicacionModel.js";
import { TelegramModel } from "../models/telegramModel.js";
import { TelegramService } from "../services/telegramService.js";

const ERRORES = {
  TELEGRAM_NO_DISPONIBLE: [503, "Telegram no está disponible. Revisa el estado del bot antes de continuar."],
  USUARIO_NO_ENCONTRADO: [404, "La cuenta no está activa o ya no existe."],
  REPRESENTANTE_NO_ENCONTRADO: [404, "El representante no está disponible."],
  NO_PERIODO_ACTIVO: [409, "Los recordatorios requieren un período escolar activo."],
  LAPSO_INVALIDO: [400, "Selecciona un lapso válido."],
  PLANTILLA_NO_ENCONTRADA: [404, "La plantilla no existe."],
  PLANTILLA_INVALIDA: [400, "Revisa el texto y los destinatarios de la plantilla."],
  PLANTILLA_DESACTIVADA: [409, "La plantilla de recordatorio está desactivada."],
  VARIABLE_INVALIDA: [400, "Usa las variables indicadas en la plantilla con el formato {{variable}}."],
  AVISO_INVALIDO: [400, "Selecciona al menos un rol y escribe un mensaje de hasta 4.000 caracteres."],
};

async function responder(res, accion, estado = 200) {
  try {
    return res.status(estado).json(jsonResponse(estado, await accion()));
  } catch (error) {
    const [status, mensaje] = ERRORES[error.message] ?? [500, "No se pudo completar la operación de Telegram."];
    if (status === 500) console.warn("[Telegram] Falló una operación de Comunicación.");
    return res.status(status).json(jsonResponse(status, { error: mensaje }));
  }
}

export class TelegramController {
  static requiereAdminActivo(req, res, next) {
    if (TelegramModel.getPerfilUsuario(req.user.id)?.role !== "admin") {
      return res.status(403).json({ error: "La cuenta administrativa debe estar activa." });
    }
    next();
  }

  static getEstadoVinculacion(req, res) {
    return responder(res, () => TelegramService.getEstadoVinculacionUsuario(req.user.id));
  }

  static generarCodigoVinculacion(req, res) {
    return responder(res, () => TelegramService.generarCodigoUsuario(req.user.id));
  }

  static desvincularPropio(req, res) {
    return responder(res, () => {
      TelegramService.desvincularUsuario(req.user.id);
      return TelegramService.getEstadoVinculacionUsuario(req.user.id);
    });
  }

  static generarCodigoRepresentante(req, res) {
    return responder(res, () => TelegramService.generarCodigoRepresentante(Number(req.params.id_representante)));
  }

  static generarCodigoUsuario(req, res) {
    return responder(res, () => TelegramService.generarCodigoUsuario(Number(req.params.id_usuario)));
  }

  static desvincularUsuario(req, res) {
    return responder(res, () => {
      TelegramService.desvincularUsuario(Number(req.params.id_usuario));
      return { ok: true };
    });
  }

  static getComunicacion(_req, res) {
    return responder(res, () => ({
      bot: TelegramService.disponibilidad(),
      plantillas: ComunicacionModel.plantillas(),
      usuarios: ComunicacionModel.directorio(),
      despachos: ComunicacionModel.despachos(),
    }));
  }

  static comprobarBot(_req, res) {
    return responder(res, () => TelegramService.comprobarDisponibilidad());
  }

  static guardarPlantilla(req, res) {
    return responder(res, () => ComunicacionModel.guardarPlantilla(req.params.evento, req.body ?? {}));
  }

  static previsualizarRecordatorio(req, res) {
    return responder(res, () => TelegramService.previsualizarRecordatorio(req.query.id_lapso));
  }

  static enviarRecordatorioNotasPendientes(req, res) {
    return responder(res, () => TelegramService.enviarRecordatoriosNotasPendientes(req.body ?? {}), 202);
  }

  static enviarAvisoLibre(req, res) {
    return responder(res, () => TelegramService.enviarAvisoLibre(req.body ?? {}), 202);
  }

  static getDespachos(_req, res) {
    return responder(res, () => ComunicacionModel.despachos());
  }
}
