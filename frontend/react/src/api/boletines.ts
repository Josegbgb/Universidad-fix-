import type { NotaVisible } from "@calificaciones";
import type { Documento } from "@documentos";
import { fetchWithAuth } from "./apiClient";

type Calificaciones = [NotaVisible | null, NotaVisible | null, NotaVisible | null, NotaVisible | null];

export type DatosBoletines = {
  periodo: string;
  anio: number;
  seccion: string;
  orientador: string | null;
  boletines: {
    id: number;
    orden: number;
    cedula: Documento;
    nombre: string;
    apellido: string;
    areas: { nombre: string; notas: Calificaciones }[];
    promedios: [number | null, number | null, number | null, number | null];
    pendientes: { nombre: string; anioOrigen: number; notas: Calificaciones }[];
  }[];
};

// El servidor verifica tanto la sesión administrativa como la matrícula vigente.
export async function obtenerBoletines(idGrado: number, idPeriodo: number, idEstudiante?: number): Promise<DatosBoletines> {
  const consulta = new URLSearchParams({ id_periodo: String(idPeriodo) });
  if (idEstudiante !== undefined) consulta.set("id_estudiante", String(idEstudiante));
  const respuesta = await fetchWithAuth(`http://localhost:1234/profesor/admin/boletines/grado/${idGrado}?${consulta}`);
  if (!respuesta.ok) {
    const datos = await respuesta.json().catch(() => null);
    throw new Error(datos?.error || datos?.message || "No se pudieron consultar los datos de los boletines.");
  }
  return respuesta.json();
}
