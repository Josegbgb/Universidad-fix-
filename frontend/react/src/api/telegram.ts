import { fetchWithAuth } from "./apiClient";

const API_URL = "http://localhost:1234/telegram";
export const rolesTelegram = ["estudiante", "profesor", "admin"] as const;
export type RolTelegram = typeof rolesTelegram[number];
export type DestinatarioTelegram = RolTelegram | "representante";
export const nombreRol: Record<DestinatarioTelegram, string> = {
  estudiante: "Estudiantes", profesor: "Profesores", admin: "Administradores", representante: "Representantes",
};

async function peticion<T>(ruta: string, method = "GET", body?: object): Promise<T> {
  const res = await fetchWithAuth(`${API_URL}${ruta}`, { method, body: body && JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.body?.error ?? data?.error ?? data?.message ?? "No se pudo consultar Telegram.");
  return (data?.body ?? data) as T;
}

export type TelegramCodigo = {
  codigo: string; expira_at: string; bot_username: string | null; enlace: string | null; instrucciones: string;
};
export type BotTelegram = {
  estado: "no_configurado" | "verificando" | "disponible" | "sin_conexion" | "conflicto";
  disponible: boolean; bot_username: string | null;
};
export type EstadoVinculo = "sin_vincular" | "vinculado" | "bloqueado";
export type TelegramEstado = {
  vinculado: boolean; vinculacion: EstadoVinculo; bot: BotTelegram;
  data: { username?: string | null; updated_at?: string } | null;
};
export type PlantillaTelegram = {
  evento: string; titulo: string; texto: string; activa: boolean;
  roles: DestinatarioTelegram[]; permitidos: DestinatarioTelegram[]; variables: string[];
};
export type UsuarioTelegram = {
  id: number; nombre: string; email: string; rol: RolTelegram;
  username: string | null; updated_at: string | null; estado: EstadoVinculo;
};
export type DespachoTelegram = {
  id: number; evento: string; destinatarios: number; sinTelegram: number;
  creado_at: string; enviados: number; fallidos: number; pendientes: number;
};
export type ResumenRecordatorio = {
  activa: boolean; periodo: string; cantidad: number; destinatarios: number; vinculados: number;
};

export const obtenerEstadoTelegram = () => peticion<TelegramEstado>("/vinculacion");
export const generarCodigoTelegram = () => peticion<TelegramCodigo>("/vinculacion/codigo", "POST");
export const desvincularTelegram = () => peticion<TelegramEstado>("/vinculacion", "DELETE");

export const obtenerComunicacion = () => peticion<{
  bot: BotTelegram; plantillas: PlantillaTelegram[]; usuarios: UsuarioTelegram[]; despachos: DespachoTelegram[];
}>("/comunicacion");
export const verificarBot = () => peticion<BotTelegram>("/disponibilidad/verificar", "POST");
export const guardarPlantillaTelegram = ({ evento, texto, roles, activa }: PlantillaTelegram) =>
  peticion<PlantillaTelegram>(`/plantillas/${evento}`, "PUT", { texto, roles, activa });
export const generarCodigoUsuario = (id: number) => peticion<TelegramCodigo>(`/usuarios/${id}/codigo`, "POST");
export const desvincularUsuario = (id: number) => peticion<{ ok: boolean }>(`/usuarios/${id}/vinculacion`, "DELETE");
export const previsualizarRecordatorio = (lapso: number) =>
  peticion<ResumenRecordatorio>(`/recordatorios/notas-pendientes/preview?id_lapso=${lapso}`);
export const enviarRecordatorioNotasPendientes = (id_lapso: number) =>
  peticion<DespachoTelegram>("/recordatorios/notas-pendientes", "POST", { id_lapso });
export const enviarAvisoLibre = (roles: RolTelegram[], texto: string) =>
  peticion<DespachoTelegram>("/avisos", "POST", { roles, texto });
export const obtenerDespachos = () => peticion<DespachoTelegram[]>("/despachos");

export const etiquetaBot: Record<BotTelegram["estado"], string> = {
  no_configurado: "Bot sin configurar", verificando: "Verificando el bot",
  disponible: "Telegram disponible", sin_conexion: "Telegram sin conexión",
  conflicto: "Otra instancia está recibiendo mensajes de este bot",
};
export const etiquetaVinculo: Record<EstadoVinculo, string> = {
  sin_vincular: "Sin vincular", vinculado: "Vinculado", bloqueado: "Chat no disponible",
};
