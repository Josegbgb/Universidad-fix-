import { Router } from "express";
import { obtenerEstadisticas, obtenerRendimiento } from "../models/estadisticasModel.js";

export const estadisticasRouter = Router();

// Devuelve únicamente agregados académicos para el panel administrativo.
estadisticasRouter.get("/", (_req, res) => {
  try {
    res.json(obtenerEstadisticas());
  } catch (error) {
    console.error("Error consultando estadísticas académicas", error);
    res.status(500).json({ error: "No se pudieron consultar las estadísticas." });
  }
});

// El mismo permiso administrativo cubre el detalle de notas y las cédulas.
estadisticasRouter.get("/rendimiento", (req, res) => {
  const { periodo, anio, seccion } = req.query;
  const esEnteroPositivo = (valor) => typeof valor === "string" && /^[1-9]\d*$/.test(valor)
    && Number.isSafeInteger(Number(valor));

  if (!esEnteroPositivo(periodo) || (anio !== undefined && !esEnteroPositivo(anio))
      || (seccion !== undefined && (typeof seccion !== "string" || !seccion.trim()))) {
    return res.status(400).json({ error: "Filtros de rendimiento inválidos." });
  }

  res.set("Cache-Control", "no-store");
  try {
    res.json(obtenerRendimiento({
      periodo: Number(periodo),
      anio: anio ? Number(anio) : null,
      seccion: seccion?.trim().toUpperCase() ?? null,
    }));
  } catch (error) {
    console.error("Error consultando el rendimiento académico", error);
    res.status(500).json({ error: "No se pudo cargar el rendimiento académico." });
  }
});