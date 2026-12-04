import { obtenerPeriodoActivo } from "./periodos";
import { fetchWithAuth } from "./apiClient";
import type { NotaRegistrable, NotaVisible } from "@calificaciones";
import type { Documento } from "@documentos";

export type NotaSabana = NotaVisible | null;
export type DocenteOrientador = { id: number; nombre: string };

export type SabanaGrado = {
  periodo: string;
  soloLectura: boolean;
  orientador: DocenteOrientador | null;
  retirosPorLapso: Partial<Record<number, number>>;
  asignaturas: {
    id_rel_grado_asignatura: number;
    nombre: string;
    docentes: string[];
  }[];
  estudiantes: {
    id_estudiante: number;
    id_rel_estudiante_grado: number;
    cedula: Documento;
    nombre: string;
    apellido: string;
    lapsoRetiro: number | null;
    // Las claves externas son relaciones de grado y asignatura. Las internas son lapsos.
    notas: Record<number, Partial<Record<number, NotaSabana>>>;
  }[];
};

export async function obtenerSabanaGrado(grado: number, idPeriodo: number): Promise<SabanaGrado> {
  // La sábana consulta el mismo período que el detalle del grado.
  const res = await fetchWithAuth(
    `http://localhost:1234/profesor/admin/sabana/grado/${grado}?id_periodo=${idPeriodo}`,
  );
  if (!res.ok) throw new Error("Error al obtener la sábana del grado");
  return res.json();
}

export async function obtenerOrientador(grado: number, idPeriodo: number): Promise<DocenteOrientador | null> {
  const res = await fetchWithAuth(urlOrientador(grado, idPeriodo));
  if (!res.ok) throw new Error("No se pudo consultar el docente orientador.");
  return (await res.json()).orientador;
}

export async function guardarOrientador(grado: number, idPeriodo: number, idProfesor: number): Promise<DocenteOrientador> {
  const res = await fetchWithAuth(urlOrientador(grado, idPeriodo), {
    method: "PATCH", body: JSON.stringify({ id_profesor: idProfesor }),
  });
  if (!res.ok) throw new Error((await res.json()).error || "No se pudo guardar el orientador.");
  return (await res.json()).orientador;
}

const urlOrientador = (grado: number, idPeriodo: number) =>
  `http://localhost:1234/profesor/admin/sabana/grado/${grado}/orientador?id_periodo=${idPeriodo}`;

export async function obtenerMisAsignaciones(correo: string) {
  const res = await fetch(
    `http://localhost:1234/profesor/mis-asignaciones/${correo}`,
  );

  if (!res.ok) throw new Error("Error al obtener asignaciones");

  return await res.json();
}

export async function cargarMisAsignaturasEstudiantes(id_rel: number) {
  const res = await fetch(
    `http://localhost:1234/profesor/asignaciones/${id_rel}`,
  );

  if (!res.ok) throw new Error("Error al obtener asignaciones");

  return await res.json();
}

export async function obtenerNotasAsignacion(id_rel: number, idPeriodo?: number) {
  // Cambio: las notas se leen dentro del periodo activo o seleccionado.
  const periodo = idPeriodo ?? (await obtenerPeriodoActivo()).id;
  const res = await fetch(
    `http://localhost:1234/profesor/notas/${id_rel}?id_periodo=${periodo}`,
  );
  console.log(res);
  if (!res.ok) throw new Error("Error al obtener notas");

  return await res.json();
}

export async function guardarNota(data: {
  id_rel_estudiante_grado: number;
  id_rel_grado_asignatura: number;
  id_lapso: number;
  nota: NotaRegistrable;
}) {
  const res = await fetch(`http://localhost:1234/profesor/notas`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  if (!res.ok) throw new Error("Error al guardar nota");

  return await res.json();
}
