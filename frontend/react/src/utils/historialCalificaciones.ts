import { definitiva, esOrientacion, literalDeNota, type NotaVisible } from "@calificaciones";

type NotaHistorial = { asignatura: string; lapso: number; nota: NotaVisible | null };
export type GradoHistorial = { anio: number; seccion: string; notas: NotaHistorial[] };

// El historial y su PDF comparten la misma definitiva y la representación de OV, NC e IN.
export function construirFilas(notas: NotaHistorial[]) {
  const agrupado: Record<string, NotaHistorial[]> = {};
  for (const nota of notas) (agrupado[nota.asignatura] ??= []).push(nota);

  return Object.entries(agrupado).map(([asignatura, materia]) => {
    const lapsos = [1, 2, 3].map((lapso) => materia.find((nota) => nota.lapso === lapso)?.nota ?? null);
    const literal = esOrientacion(asignatura);
    const [lapso1, lapso2, lapso3] = lapsos.map((nota) => String((literal ? literalDeNota(nota) : nota) ?? "-"));
    return { asignatura, lapso1, lapso2, lapso3, definitiva: String(definitiva(lapsos, literal, true) ?? "-") };
  });
}
