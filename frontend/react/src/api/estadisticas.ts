import { fetchWithAuth } from "./apiClient";
import type { PeriodoEscolar } from "./periodos";

type Grupo = { id_periodo: number; anio: number; seccion: string };

export type Totales = {
  matriculados: number;
  aprobados: number;
  reprobados: number;
  aprobadosConPendientes: number;
  enRevision: number;
  conPendientes: number;
};

export type Estadisticas = {
  periodos: PeriodoEscolar[];
  grupos: (Grupo & Totales & { femenino: number; masculino: number })[];
  materias: (Grupo & {
    fase: string;
    id_asignatura: number;
    nombre: string;
    suma: number;
    evaluados: number;
    aprobados: number;
    inasistencias: number;
    faltantes: number;
  })[];
};

// Usa la sesión existente para consultar los agregados de SQLite.
export async function obtenerEstadisticas(signal: AbortSignal): Promise<Estadisticas> {
  const respuesta = await fetchWithAuth("http://localhost:1234/estadisticas", { signal });
  if (!respuesta.ok) throw new Error("No se pudieron cargar las estadísticas.");
  return respuesta.json();
}

type GrupoRendimiento = {
  anio: number;
  seccion: string;
  matriculados: number;
  conPromedio: number;
  promedio: number | null;
  enRiesgo: number;
  reprobados: number;
  lapsosRegistrados: number;
  lapsosEsperados: number;
};

export type FichaRendimiento = {
  id: number;
  nombre: string;
  apellido: string;
  anio: number;
  seccion: string;
  promedio: number | null;
  materiasConPromedio: number;
  totalMaterias: number;
};

export type NotaRendimiento = import("@calificaciones").NotaVisible | null;

export type Rendimiento =
  | {
      vista: "seccion";
      grupos: GrupoRendimiento[];
      asignaturas: { id: number; nombre: string }[];
      alumnos: (FichaRendimiento & {
        cedula: number;
        notas: Record<number, { definitiva: NotaRendimiento; lapsos: NotaRendimiento[] } | undefined>;
      })[];
    }
  | { vista: "resumen"; grupos: GrupoRendimiento[]; destacados: FichaRendimiento[]; bajos: FichaRendimiento[] };

// Solo pide las cédulas y los lapsos al abrir un grado y una sección concretos.
export async function obtenerRendimiento(periodo: string, anio: string, seccion: string, signal: AbortSignal): Promise<Rendimiento> {
  const filtros = new URLSearchParams({ periodo });
  if (anio) filtros.set("anio", anio);
  if (seccion) filtros.set("seccion", seccion);
  const respuesta = await fetchWithAuth(`http://localhost:1234/estadisticas/rendimiento?${filtros}`, { signal });
  if (!respuesta.ok) throw new Error("No se pudo cargar el rendimiento académico.");
  return respuesta.json();
}
