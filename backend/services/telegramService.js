import TelegramBot from "node-telegram-bot-api";
import { setTimeout as esperar } from "node:timers/promises";
import { TelegramModel } from "../models/telegramModel.js";
import { ComunicacionModel, ROLES_USUARIO } from "../models/comunicacionModel.js";
import { PeriodoModel } from "../models/periodoModel.js";
import { esOrientacion, literalDeNota } from "../../shared/calificaciones.mjs";

const FASES = {
  finalizacion: "Finalización", revision: "Revisión", revision_especial: "Revisión especial",
  pendiente_oct: "Materias Pendientes de octubre", pendiente_dic: "Materias Pendientes de diciembre",
  pendiente_ene: "Materias Pendientes de enero", pendiente_jun: "Materias Pendientes de junio",
};
let bot = null;
let username = null;
let estado = "no_configurado";
let iniciado = false;
let procesando = false;
let siguienteEnvio = 0;
const siguientePorChat = new Map();

export class TelegramService {
  static iniciarBot() {
    if (iniciado) return;
    TelegramModel.ensureSchema();
    ComunicacionModel.iniciar();
    iniciado = true;
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (!token) return;

    estado = "verificando";
    bot = new TelegramBot(token, {
      polling: { params: { timeout: 20 } },
      request: { timeoutMs: 35_000, maxRetriesOn429: 0 },
    });
    bot.on("message", (mensaje) => void this._manejarMensaje(mensaje));
    bot.on("polling_error", (error) => {
      if (error.response?.status === 409) estado = "conflicto";
    });
    void this._comprobarBot();
    setInterval(() => void this._comprobarBot(), 60_000).unref();
    setInterval(() => void this._procesar(), 1_000).unref();
  }

  static async _comprobarBot() {
    try {
      const perfil = await bot.getMe();
      username = perfil.username;
      if (estado !== "conflicto") estado = "disponible";
    } catch {
      estado = "sin_conexion";
    }
    return this.disponibilidad();
  }

  static disponibilidad() {
    return { estado, disponible: estado === "disponible", bot_username: username };
  }

  static comprobarDisponibilidad() {
    if (!bot) return this.disponibilidad();
    if (estado === "conflicto") estado = "verificando";
    return this._comprobarBot();
  }

  static getEstadoVinculacionUsuario(id_usuario) {
    const datos = TelegramModel.getEstadoVinculacion({ tipo_entidad: "usuario", id_entidad: Number(id_usuario) });
    return {
      vinculacion: datos?.bloqueado_at ? "bloqueado" : datos ? "vinculado" : "sin_vincular",
      vinculado: Boolean(datos),
      data: datos ? { username: datos.username, updated_at: datos.updated_at } : null,
      bot: this.disponibilidad(),
    };
  }

  static _exigirBot() {
    if (estado !== "disponible") throw new Error("TELEGRAM_NO_DISPONIBLE");
  }

  static _codigo(tipo, id) {
    this._exigirBot();
    const codigo = TelegramModel.generarCodigo({ tipo_entidad: tipo, id_entidad: id });
    return {
      ...codigo, bot_username: username,
      enlace: username ? `https://t.me/${username}?start=${codigo.codigo}` : null,
      instrucciones: "Abre el bot en tu chat privado. Pulsa Iniciar o envíale /vincular seguido del código.",
    };
  }

  static generarCodigoUsuario(id) {
    if (!TelegramModel.getPerfilUsuario(id)) throw new Error("USUARIO_NO_ENCONTRADO");
    return this._codigo("usuario", id);
  }

  static generarCodigoRepresentante(id) {
    if (!TelegramModel.getRepresentanteBasico(id)) throw new Error("REPRESENTANTE_NO_ENCONTRADO");
    return this._codigo("representante", id);
  }

  static desvincularUsuario(id) {
    if (!TelegramModel.getPerfilUsuario(id)) throw new Error("USUARIO_NO_ENCONTRADO");
    TelegramModel.desvincularUsuario(id);
  }

  static _audiencia(roles) {
    return ComunicacionModel.directorio().filter((u) => roles.includes(u.rol)).map((u) => u.id);
  }

  static _destinosUsuarios(ids, mensaje) {
    return [...new Set(ids)].map((id) => ({ vinculo: TelegramModel.getChatUsuario(id), mensaje }));
  }

  static _despachar(evento, destinos) {
    const resultado = ComunicacionModel.crearDespacho(evento, destinos);
    void this._procesar();
    return resultado;
  }

  static _render(texto, datos) {
    return texto.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, clave) => String(datos[clave] ?? "")).trim().slice(0, 4000);
  }

  static _aviso(evento, datos, estudiante) {
    if (!bot) return;
    try {
      const plantilla = ComunicacionModel.plantilla(evento);
      if (!plantilla.activa) return;
      const mensaje = this._render(plantilla.texto, datos);
      if (!mensaje) return;
      const ids = estudiante
        ? this._audiencia(plantilla.roles.filter((rol) => rol === "admin"))
        : this._audiencia(plantilla.roles);
      if (estudiante && plantilla.roles.includes("estudiante")) ids.push(estudiante.id_usuario);
      const destinos = this._destinosUsuarios(ids.filter(Boolean), mensaje);
      if (estudiante && plantilla.roles.includes("representante")) {
        for (const representante of TelegramModel.getRepresentantesPorEstudiante(estudiante.id)) {
          destinos.push({ vinculo: TelegramModel.getChatRepresentante(representante.id), mensaje });
        }
      }
      if (destinos.some(({ vinculo }) => vinculo && !vinculo.bloqueado_at)) this._despachar(evento, destinos);
    } catch {
      console.warn("[Telegram] No se pudo registrar un aviso académico.", evento);
    }
  }

  static notificarCargaNota(ids) {
    if (!bot) return;
    try {
      const nota = TelegramModel.getDetalleNota(ids);
      if (!nota) return;
      this._aviso("carga_nota", {
        estudiante: `${nota.nombre} ${nota.apellido}`, periodo: nota.periodo,
        curso: `${nota.anio}.º ${nota.seccion.toUpperCase()}`, asignatura: nota.asignatura,
        lapso: nota.lapso, evaluacion: `Lapso ${nota.lapso}`, nota: esOrientacion(nota.asignatura) ? literalDeNota(nota.nota) : nota.nota,
      }, { id: nota.id_estudiante, id_usuario: nota.id_usuario_estudiante });
    } catch {
      console.warn("[Telegram] No se pudo consultar la calificación guardada.");
    }
  }

  static notificarNotaDeFase(idPendiente) {
    if (!bot) return;
    try {
      const nota = TelegramModel.getDetalleNotaDeFase(idPendiente);
      if (!nota) return;
      this._aviso("carga_nota", {
        estudiante: `${nota.nombre} ${nota.apellido}`, periodo: nota.periodo,
        curso: `${nota.anio}.º ${nota.seccion.toUpperCase()}`, asignatura: nota.asignatura,
        lapso: FASES[nota.fase], evaluacion: FASES[nota.fase],
        nota: esOrientacion(nota.asignatura) ? literalDeNota(nota.nota) : nota.nota,
      }, { id: nota.id_estudiante, id_usuario: nota.id_usuario_estudiante });
    } catch {
      console.warn("[Telegram] No se pudo consultar la nota de la fase.");
    }
  }

  static notificarResultadoFinal(id_estudiante, datos) {
    if (!bot) return;
    try {
      const estudiante = TelegramModel.getEstudianteBasico(id_estudiante);
      if (estudiante) this._aviso("resultado_final", { ...datos, estudiante: `${estudiante.nombre} ${estudiante.apellido}` }, estudiante);
    } catch {
      console.warn("[Telegram] No se pudo consultar el resultado final.");
    }
  }

  static conAvisosDeFase(idPeriodo, cambiar) {
    if (!bot) return cambiar();
    const activo = PeriodoModel.getActivo()?.id;
    const anterior = idPeriodo ? PeriodoModel.getFasesByPeriodo(idPeriodo) : [];
    const resultado = cambiar();
    try {
      const periodo = idPeriodo ? PeriodoModel.getById(idPeriodo) : null;
      if (periodo) {
        for (const fase of PeriodoModel.getFasesByPeriodo(idPeriodo)) {
          const antes = anterior.find((item) => item.fase === fase.fase);
          if (fase.abierta && !antes?.abierta) this._aviso("fase_abierta", { fase: FASES[fase.fase], periodo: periodo.nombre });
          if (!fase.abierta && antes?.abierta && fase.cerrada_at) this._aviso("fase_cerrada", { fase: FASES[fase.fase], periodo: periodo.nombre });
        }
      }
      const nuevo = PeriodoModel.getActivo();
      if (nuevo && nuevo.id !== activo) {
        this._aviso("nuevo_periodo", { periodo: nuevo.nombre });
        if (nuevo.id !== idPeriodo) {
          for (const fase of PeriodoModel.getFasesByPeriodo(nuevo.id).filter((item) => item.abierta)) {
            this._aviso("fase_abierta", { fase: FASES[fase.fase], periodo: nuevo.nombre });
          }
        }
      }
    } catch {
      console.warn("[Telegram] No se pudieron consultar los cambios de fase.");
    }
    return resultado;
  }

  static prepararRecordatorio(id_lapso, id_periodo) {
    if (id_lapso != null && ![1, 2, 3].includes(Number(id_lapso))) throw new Error("LAPSO_INVALIDO");
    const periodo = TelegramModel.getPeriodoActivo();
    if (!periodo || (id_periodo != null && Number(id_periodo) !== periodo.id)) throw new Error("NO_PERIODO_ACTIVO");
    const lapso = id_lapso ? Number(id_lapso) : null;
    const grupos = new Map();
    for (const item of TelegramModel.getProfesoresConNotasPendientes({ id_periodo: periodo.id, id_lapso: lapso })) {
      if (!grupos.has(item.id_profesor)) grupos.set(item.id_profesor, { ...item, grupos: [], cantidad: 0 });
      const grupo = grupos.get(item.id_profesor);
      grupo.grupos.push(item);
      grupo.cantidad += item.pendientes;
    }
    const plantilla = ComunicacionModel.plantilla("recordatorio_notas");
    const destinos = [...grupos.values()].map((grupo) => {
      const detalle = grupo.grupos.slice(0, 8)
        .map((item) => `• ${item.anio}.º ${item.seccion.toUpperCase()}, ${item.asignatura} · Lapso ${item.lapso}: ${item.pendientes}`);
      if (grupo.grupos.length > 8) detalle.push(`Y ${grupo.grupos.length - 8} asignaciones más.`);
      return {
        vinculo: grupo.id_usuario ? TelegramModel.getChatUsuario(grupo.id_usuario) : null,
        mensaje: this._render(plantilla.texto, {
          profesor: `${grupo.nombre} ${grupo.apellido}`, periodo: periodo.nombre,
          lapso: lapso ? `lapso ${lapso}` : "todos los lapsos", cantidad: grupo.cantidad, detalle: detalle.join("\n"),
        }),
      };
    });
    return { plantilla, destinos, periodo, cantidad: [...grupos.values()].reduce((total, grupo) => total + grupo.cantidad, 0) };
  }

  static previsualizarRecordatorio(id_lapso) {
    const { plantilla, destinos, periodo, cantidad } = this.prepararRecordatorio(id_lapso);
    return { activa: plantilla.activa, periodo: periodo.nombre, cantidad,
      destinatarios: destinos.length, vinculados: destinos.filter(({ vinculo }) => vinculo && !vinculo.bloqueado_at).length };
  }

  static enviarRecordatoriosNotasPendientes({ id_periodo, id_lapso }) {
    this._exigirBot();
    const { plantilla, destinos } = this.prepararRecordatorio(id_lapso, id_periodo);
    if (!plantilla.activa) throw new Error("PLANTILLA_DESACTIVADA");
    return this._despachar("recordatorio_notas", destinos);
  }

  static enviarAvisoLibre({ roles, texto }) {
    this._exigirBot();
    if (!Array.isArray(roles) || !roles.length || roles.some((rol) => !ROLES_USUARIO.includes(rol)) ||
        typeof texto !== "string" || !texto.trim() || texto.length > 4000) throw new Error("AVISO_INVALIDO");
    return this._despachar("aviso_libre", this._destinosUsuarios(this._audiencia(roles), texto.trim()));
  }

  static async _manejarMensaje(message) {
    if (message.chat?.type !== "private" || !message.text) return;
    const chat = String(message.chat.id);
    const texto = message.text.trim();
    if (estado === "conflicto") estado = "disponible";
    const codigo = /^(?:\/(?:vincular|start)\s+)?([a-z0-9]{6,10})$/i.exec(texto)?.[1];
    let respuesta = "Para vincular tu cuenta, abre Mi Perfil en el sistema, genera un código y envíalo con /vincular.";
    if (codigo) {
      try {
        TelegramModel.vincularChatConCodigo({ codigo, chat_id: chat, username: message.from?.username,
          first_name: message.from?.first_name, last_name: message.from?.last_name });
        respuesta = "La cuenta de Telegram quedó vinculada. Ya puedes recibir avisos del liceo.";
      } catch (error) {
        respuesta = error.message === "CHAT_YA_VINCULADO" ? "Este chat ya está vinculado a otra cuenta del sistema."
          : "Código inválido o vencido. Genera uno nuevo desde el sistema.";
      }
    }
    try { await this._enviar(chat, respuesta); } catch { /* El próximo intento puede iniciarse desde el perfil. */ }
  }

  static async _enviar(chat, texto, sigueVinculado = () => true) {
    // Se espacian los envíos globales y los de cada chat. Los 429 respetan el tiempo de Telegram.
    for (let intento = 0; intento < 3; intento++) {
      const ahora = Date.now();
      const turno = Math.max(ahora, siguienteEnvio, siguientePorChat.get(chat) ?? 0);
      siguienteEnvio = turno + 50;
      siguientePorChat.set(chat, turno + 1100);
      if (turno > ahora) await esperar(turno - ahora);
      if (!sigueVinculado()) return false;
      try {
        await bot.sendMessage(chat, texto, { link_preview_options: { is_disabled: true } });
        return true;
      } catch (error) {
        if (error.response?.status !== 429) throw error;
        const pausa = Math.max(1, Number(error.response.body?.parameters?.retry_after) || 1) * 1000;
        siguienteEnvio = Math.max(siguienteEnvio, Date.now() + pausa);
        if (intento === 2) throw error;
      }
    }
  }

  static async _procesar() {
    if (procesando || estado !== "disponible") return;
    procesando = true;
    try {
      while (estado === "disponible") {
        const entrega = ComunicacionModel.tomarEntrega();
        if (!entrega) break;
        try {
          const enviado = await this._enviar(entrega.chat_id, entrega.mensaje, () => ComunicacionModel.vinculoDisponible(entrega));
          ComunicacionModel.cerrarEntrega(entrega, enviado ? "enviado" : "fallido");
        } catch (error) {
          const status = error.response?.status;
          ComunicacionModel.cerrarEntrega(entrega, "fallido", status === 403);
          if (!status || status >= 500 || status === 401) estado = "sin_conexion";
        }
      }
    } catch {
      console.warn("[Telegram] No se pudo procesar la cola de avisos.");
    } finally {
      procesando = false;
    }
  }
}
