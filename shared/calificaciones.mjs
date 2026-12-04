// Equivalencias para calcular definitivas y leer notas numéricas de OV de períodos anteriores.
export const LITERALES_OV = /** @type {const} */ (["A", "B", "C", "D", "E"]);
const PUNTAJES = { A: 19, B: 16, C: 13, D: 10, E: 7 };

export function esOrientacion(nombre) {
  return String(nombre ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .trim().toLowerCase() === "orientacion vocacional";
}

export function literalDeNota(nota) {
  if (typeof nota !== "number") return nota;
  const entera = Math.round(nota);
  if (entera >= 19) return "A";
  if (entera >= 16) return "B";
  if (entera >= 13) return "C";
  return entera >= 10 ? "D" : "E";
}

export function leerNota(valor, literal, aceptarNumero = false) {
  const texto = String(valor ?? "").trim().toUpperCase();
  if (texto === "IN") return texto;
  if (literal && LITERALES_OV.includes(texto)) return texto;
  if (literal && !aceptarNumero) return null;
  if (!/^\d+(?:[.,]\d+)?$/.test(texto)) return null;
  const nota = Number(texto.replace(",", "."));
  return nota >= 0 && nota <= 20 ? Math.round(nota) : null;
}

export function puntaje(nota) {
  if (typeof nota === "number") return Math.round(nota);
  return Object.hasOwn(PUNTAJES, nota) ? PUNTAJES[nota] : 0;
}

export function notaLapso(nota) {
  return typeof nota === "number" ? Math.round(nota) : nota;
}

export function definitiva(lapsos, literal, usarTodosLosLapsos = false) {
  const evaluados = lapsos.filter((nota) => nota !== null && nota !== undefined && nota !== "");
  if (evaluados.includes("NC")) return "NC";
  if (!evaluados.length) return null;
  if (evaluados.every((nota) => nota === "IN")) return "IN";
  const divisor = usarTodosLosLapsos ? lapsos.length : evaluados.length;
  const promedio = Math.round(evaluados.reduce((suma, nota) => suma + puntaje(nota), 0) / divisor);
  return literal ? literalDeNota(promedio) : promedio;
}

export function notaAprobada(nota) {
  return Math.round(puntaje(nota)) >= 10;
}

// Solo se interpola un nombre de columna definido por el modelo, nunca un valor de usuario.
export function puntajeSql(columna) {
  const casos = LITERALES_OV.map((literal) => `WHEN '${literal}' THEN ${PUNTAJES[literal]}`).join(" ");
  return `(CASE ${columna} ${casos} ELSE ROUND(COALESCE(${columna}, 0)) END)`;
}
