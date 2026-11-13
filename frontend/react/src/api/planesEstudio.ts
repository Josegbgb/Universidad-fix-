import { fetchWithAuth } from "./apiClient";

const API_URL = "http://localhost:1234/planes-estudio";

export const CODIGO_PLAN_PLANILLA = "31060";

export type AsignaturaPlan = {
  id_asignatura: number;
  nombre: string;
  abreviatura: string;
};

export type PlanEstudio = {
  id: number;
  codigo: string;
  nombre: string;
  activo: number;
  asignaturas: AsignaturaPlan[];
};

async function unwrap<T>(res: Response): Promise<T> {
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      data?.body?.mensaje ?? data?.body?.error ?? data?.error ?? "ERROR_PLAN",
    );
  }
  return (data?.body ?? data) as T;
}

export async function obtenerPlanesEstudio() {
  const res = await fetchWithAuth(API_URL);
  return unwrap<PlanEstudio[]>(res);
}

export async function obtenerPlanActivo() {
  const res = await fetchWithAuth(`${API_URL}/activo`);
  return unwrap<Partial<PlanEstudio>>(res);
}

export async function aplicarPlanEstudio(idPlan: number) {
  const res = await fetchWithAuth(`${API_URL}/${idPlan}/aplicar`, {
    method: "PATCH",
  });
  return unwrap(res);
}

export async function desactivarPlanEstudio() {
  const res = await fetchWithAuth(`${API_URL}/desactivar`, { method: "PATCH" });
  return unwrap(res);
}