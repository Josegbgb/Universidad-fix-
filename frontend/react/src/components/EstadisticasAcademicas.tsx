import { useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Card, CardContent, CircularProgress, MenuItem, Stack,
  Tab, Tabs, TextField, Typography,
} from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import { useTheme } from "@mui/material/styles";
import { exportarTableroPDF } from "@/utils/exportarTableroPDF";
import RendimientoAcademico from "./RendimientoAcademico";
import { DistribucionEstudiantes, GraficoColumnas, usePaletaEstadisticas } from "./GraficosEstadisticas";
import { obtenerEstadisticas, type Estadisticas, type Totales } from "@/api/estadisticas";

const indicadores: { clave: keyof Totales; titulo: string }[] = [
  { clave: "matriculados", titulo: "Matrícula total" },
  { clave: "aprobados", titulo: "Aprobados" },
  { clave: "reprobados", titulo: "Reprobados" },
  { clave: "aprobadosConPendientes", titulo: "Aprobados con pendientes" },
  { clave: "conPendientes", titulo: "Estudiantes con materias pendientes" },
  { clave: "enRevision", titulo: "En revisión" },
];

const etapas = [
  { clave: "finalizacion", titulo: "Finalización", fases: [] },
  { clave: "revision", titulo: "Revisión", fases: [
    ["revision", "Revisión ordinaria"], ["revision_especial", "Revisión especial"],
  ] },
  { clave: "pendientes", titulo: "Materias pendientes", fases: [
    ["pendiente_oct", "Octubre"], ["pendiente_dic", "Diciembre"],
    ["pendiente_ene", "Enero"], ["pendiente_jun", "Junio"],
  ] },
];

function sumar(filas: Totales[], clave: keyof Totales) {
  return filas.reduce((total, fila) => total + fila[clave], 0);
}

// Los estados son excluyentes. La matrícula total incluye a quienes siguen cursando.
function resumenPeriodo(grupos: Totales[]) {
  const matriculados = sumar(grupos, "matriculados");
  const aprobados = sumar(grupos, "aprobados");
  const reprobados = sumar(grupos, "reprobados");
  const pendientes = sumar(grupos, "aprobadosConPendientes");
  const enRevision = sumar(grupos, "enRevision");
  return {
    matriculados, aprobados, reprobados, pendientes, enRevision,
    cursando: matriculados - aprobados - reprobados - pendientes - enRevision,
  };
}

export default function EstadisticasAcademicas() {
  const paleta = usePaletaEstadisticas();
  const [datos, setDatos] = useState<Estadisticas>();
  const [periodo, setPeriodo] = useState("");
  const [grado, setGrado] = useState("");
  const [seccion, setSeccion] = useState("");
  const [revision, setRevision] = useState(0);
  const [etapa, setEtapa] = useState(etapas[0]);
  const [fase, setFase] = useState("");
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [errorPDF, setErrorPDF] = useState("");
  const [exportando, setExportando] = useState(false);
  const tablero = useRef<HTMLDivElement>(null);
  const tema = useTheme();
  const { primary, info, success, error: rojo, warning } = paleta;

  // Selecciona el año activo al entrar y permite volver a consultar SQLite.
  useEffect(() => {
    const controller = new AbortController();
    obtenerEstadisticas(controller.signal).then((respuesta) => {
      if (controller.signal.aborted) return;
      setDatos(respuesta);
      setPeriodo((anterior) => respuesta.periodos.some((p) => String(p.id) === anterior)
        ? anterior
        : String((respuesta.periodos.find((p) => p.activo) ?? respuesta.periodos[0])?.id ?? ""));
    }).catch(() => {
      if (!controller.signal.aborted) setError("No se pudieron cargar las estadísticas.");
    }).finally(() => {
      if (!controller.signal.aborted) setCargando(false);
    });
    return () => controller.abort();
  }, [revision]);

  const gruposPeriodo = datos?.grupos.filter((g) => g.id_periodo === Number(periodo)) ?? [];
  const grados = [...new Set(gruposPeriodo.map((g) => String(g.anio)))];
  const secciones = [...new Set(gruposPeriodo.filter((g) => !grado || String(g.anio) === grado)
    .map((g) => g.seccion))].sort();
  const coincide = (g: { anio: number; seccion: string }) =>
    (!grado || String(g.anio) === grado) && (!seccion || g.seccion === seccion);
  const grupos = gruposPeriodo.filter(coincide);
  const resumen = resumenPeriodo(grupos);
  const femenino = grupos.reduce((total, grupo) => total + grupo.femenino, 0);
  const masculino = grupos.reduce((total, grupo) => total + grupo.masculino, 0);
  const resultadosPeriodo = [
    { clave: "aprobados", nombre: "Aprobados", color: success.main },
    { clave: "pendientes", nombre: "Aprobados con pendientes", color: warning.main },
    { clave: "reprobados", nombre: "Reprobados", color: rojo.main },
    { clave: "enRevision", nombre: "En revisión", color: info.main },
    { clave: "cursando", nombre: "Cursando o sin cierre", color: paleta.text.disabled },
  ] as const;

  // Los filtros de período y matrícula también se aplican a cada intento histórico.
  const fasesVisibles = fase ? [fase] : etapa.fases.length
    ? etapa.fases.map(([clave]) => clave)
    : [etapa.clave];
  const materias = new Map<number, {
    nombre: string; suma: number; evaluados: number; aprobados: number;
    inasistencias: number; faltantes: number;
  }>();
  for (const m of datos?.materias ?? []) {
    if (m.id_periodo !== Number(periodo) || !coincide(m) || !fasesVisibles.includes(m.fase)) continue;
    const total = materias.get(m.id_asignatura) ?? {
      nombre: m.nombre, suma: 0, evaluados: 0, aprobados: 0, inasistencias: 0, faltantes: 0,
    };
    total.suma += m.suma;
    total.evaluados += m.evaluados;
    total.aprobados += m.aprobados;
    total.inasistencias += m.inasistencias;
    total.faltantes += m.faltantes;
    materias.set(m.id_asignatura, total);
  }
  const resultados = [...materias.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const esFinalizacion = etapa.clave === "finalizacion";
  const totalIN = resultados.reduce((total, m) => total + m.inasistencias, 0);
  const rendimiento = resultados.filter((m) => m.evaluados > 0).map((m) => ({
    nombre: m.nombre, evaluados: m.evaluados, aprobados: m.aprobados,
    promedio: Number((m.suma / m.evaluados).toFixed(2)),
    tasa: Number(((m.aprobados / m.evaluados) * 100).toFixed(1)),
  }));

  // Mantiene el orden de los años escolares y deja un hueco si el grupo no tiene registros.
  const comparacion = [...(datos?.periodos ?? [])].sort((a, b) => a.nombre.localeCompare(b.nombre))
    .map((p) => {
      const filas = datos?.grupos.filter((g) => g.id_periodo === p.id && coincide(g)) ?? [];
      return {
        nombre: p.nombre,
        ...(filas.length ? resumenPeriodo(filas) : {
          matriculados: null, aprobados: null, reprobados: null,
          pendientes: null, enRevision: null, cursando: null,
        }),
      };
    });

  async function exportarPDF() {
    const contenido = tablero.current;
    if (!contenido || exportando) return;
    setErrorPDF("");
    if (contenido.querySelector('[aria-label="Cargando rendimiento académico"]')) {
      setErrorPDF("El seguimiento aún se está cargando. Espera a que aparezcan los resultados.");
      return;
    }
    setExportando(true);
    try {
      const anio = datos?.periodos.find((p) => String(p.id) === periodo)?.nombre;
      const nombre = ["estadisticas", anio, grado, seccion].filter(Boolean).join("-");
      const fondo = getComputedStyle(contenido).getPropertyValue("--mui-palette-background-default").trim()
        || tema.palette.background.default;
      await exportarTableroPDF(contenido, `${nombre}.pdf`, fondo);
    } catch (error) {
      console.error("No se pudo exportar el tablero", error);
      setErrorPDF("No se pudo generar el PDF del tablero. Intenta volver a exportar.");
    } finally {
      setExportando(false);
    }
  }
  return (
      <Box>
        {errorPDF && <Alert severity="warning" sx={{ mb: 2 }}>{errorPDF}</Alert>}
        <Stack ref={tablero} spacing={3} sx={{ color: "text.primary" }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, flexWrap: "wrap", alignItems: "center" }}>
        <Box>
          <Typography variant="h4" component="h1" fontWeight={700}>Estadísticas académicas</Typography>
          <Typography color="text.secondary">Matrícula, resultados y evolución por año escolar.</Typography>
        </Box>
        <Button variant="outlined" startIcon={<PictureAsPdfIcon />} data-html2canvas-ignore
          disabled={!datos || cargando || exportando} onClick={() => void exportarPDF()}>
          {exportando ? "Exportando…" : "Exportar PDF"}
        </Button>
      </Box>
      <Card variant="outlined">
        <CardContent>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <TextField select size="small" label="Período escolar" value={periodo} sx={{ minWidth: 195 }}
              disabled={!datos?.periodos.length}
              onChange={(e) => { setPeriodo(e.target.value); setGrado(""); setSeccion(""); }}>
              <MenuItem value="" disabled>Selecciona un período</MenuItem>
              {datos?.periodos.map((p) => (
                <MenuItem key={p.id} value={String(p.id)}>{p.nombre}{p.activo ? " · Activo" : p.cerrado ? " · Cerrado" : ""}</MenuItem>
              ))}
            </TextField>
            <TextField select size="small" label="Grado" value={grado} sx={{ minWidth: 140 }}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
              onChange={(e) => { setGrado(e.target.value); setSeccion(""); }}>
              <MenuItem value="">Todos</MenuItem>
              {grados.map((g) => <MenuItem key={g} value={g}>{g}° año</MenuItem>)}
            </TextField>
            <TextField select size="small" label="Sección" value={seccion} sx={{ minWidth: 130 }}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
              onChange={(e) => setSeccion(e.target.value)}>
              <MenuItem value="">Todas</MenuItem>
              {secciones.map((s) => <MenuItem key={s} value={s}>{s.toUpperCase()}</MenuItem>)}
            </TextField>
            <Button variant="outlined" startIcon={<RefreshIcon />} disabled={cargando} data-html2canvas-ignore
              onClick={() => { setError(""); setCargando(true); setRevision((n) => n + 1); }}>
              Actualizar
            </Button>
          </Stack>
        </CardContent>
      </Card>
      {cargando && <CircularProgress size={24} aria-label="Cargando estadísticas" />}
      {error && <Alert severity="error">{error}</Alert>}
      {datos && (
        <>
          {!grupos.length && <Alert severity="info">No hay matrícula para esta selección.</Alert>}
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 2 }}>
            {indicadores.map(({ clave, titulo }) => (
              <Card key={clave} variant="outlined">
                <CardContent>
                  <Typography variant="body2" color="text.secondary">{titulo}</Typography>
                  <Typography variant="h4" fontWeight={700}>{sumar(grupos, clave)}</Typography>
                </CardContent>
              </Card>
            ))}
          </Box>
          <Typography variant="h5" component="h2" fontWeight={700}>Matrícula y comparación histórica</Typography>
          <GraficoColumnas titulo="Evolución de la matrícula por período"
            ayuda="La línea muestra el total matriculado. Las columnas muestran cómo se distribuye por estado."
            filas={comparacion.some((p) => p.matriculados !== null) ? comparacion : []}
            series={[...resultadosPeriodo]} apilado
            linea={{ clave: "matriculados", nombre: "Matrícula total", color: paleta.text.primary }} />
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
            <DistribucionEstudiantes titulo="Resultados del período"
              categorias={resultadosPeriodo.map(({ clave, nombre, color }) => ({
                nombre, total: resumen[clave], fill: color,
              }))} />
            <DistribucionEstudiantes titulo="Matrícula por género" dona categorias={[
              { nombre: "Femenino", total: femenino, fill: primary.main },
              { nombre: "Masculino", total: masculino, fill: paleta.secondary.main },
              { nombre: "Sin registro", total: resumen.matriculados - femenino - masculino, fill: paleta.text.disabled },
            ]} />
          </Box>
          <GraficoColumnas titulo="Matrícula por año y sección"
            filas={grupos.map((g) => ({ nombre: `${g.anio}° ${g.seccion.toUpperCase()}`, total: g.matriculados }))}
            series={[{ clave: "total", nombre: "Estudiantes", color: primary.main }]} />
          <Card variant="outlined">
            <CardContent>
              <Typography variant="h6" component="h2">Resultados por etapa</Typography>
              <Tabs value={etapa.clave} variant="scrollable" scrollButtons="auto"
                aria-label="Etapa académica"
                onChange={(_, clave: string) => {
                  setEtapa(etapas.find((opcion) => opcion.clave === clave) ?? etapas[0]);
                  setFase("");
                }}>
                {etapas.map((opcion) => <Tab key={opcion.clave} id={`tab-${opcion.clave}`}
                  aria-controls="panel-etapa" value={opcion.clave} label={opcion.titulo} />)}
              </Tabs>
              <Stack id="panel-etapa" role="tabpanel" aria-labelledby={`tab-${etapa.clave}`} spacing={2} sx={{ mt: 2 }}>
                {etapa.fases.length > 0 && (
                  <TextField select size="small" label="Fase" value={fase} sx={{ alignSelf: "start", minWidth: 190 }}
                    slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
                    onChange={(e) => setFase(e.target.value)}>
                    <MenuItem value="">Todas las fases</MenuItem>
                    {etapa.fases.map(([clave, titulo]) => <MenuItem key={clave} value={clave}>{titulo}</MenuItem>)}
                  </TextField>
                )}
                <Typography fontWeight={700}>
                  IN (inasistencias registradas): {resultados.length ? totalIN : "Sin datos"}
                </Typography>
                <GraficoColumnas titulo="Resultados por materia" porMateria apilado
                  ayuda={esFinalizacion
                    ? "Cada columna cuenta las definitivas numéricas de la materia."
                    : "Cada columna cuenta los intentos de las fases seleccionadas, incluidas las IN y los intentos sin nota."}
                  filas={resultados.map((m) => ({
                    nombre: m.nombre, aprobados: m.aprobados, reprobados: m.evaluados - m.aprobados,
                    inasistencias: m.inasistencias, faltantes: m.faltantes,
                  }))}
                  series={[
                    { clave: "aprobados", nombre: "Aprobadas", color: success.main },
                    { clave: "reprobados", nombre: "Reprobadas", color: rojo.main },
                    ...(esFinalizacion ? [] : [
                      { clave: "inasistencias", nombre: "IN (inasistencias)", color: warning.main },
                      { clave: "faltantes", nombre: "Sin nota", color: info.main },
                    ]),
                  ]} />
                {/* En Finalización las IN cuentan lapsos y las definitivas cuentan alumnos por materia. */}
                {esFinalizacion && (
                  <GraficoColumnas titulo="IN por materia" porMateria
                    ayuda="Cuenta las inasistencias registradas en los lapsos de cada materia."
                    filas={resultados.map((m) => ({ nombre: m.nombre, total: m.inasistencias }))}
                    series={[{ clave: "total", nombre: "IN registradas", color: warning.main }]} />
                )}
                <GraficoColumnas titulo="Nota promedio por materia" filas={rendimiento} maximo={20} porMateria umbral={10}
                  ayuda="Escala de 0 a 20. La línea punteada indica la nota mínima de aprobación."
                  series={[{ clave: "promedio", nombre: "Nota promedio", color: primary.main }]} />
                <GraficoColumnas titulo="Aprobación por materia" filas={rendimiento} maximo={100} porMateria unidad="%"
                  ayuda="Proporción de notas numéricas con 10 puntos o más. Al seleccionar una columna verás cuántas aprobaron del total."
                  series={[{ clave: "tasa", nombre: "Aprobación", color: success.main }]} />
              </Stack>
            </CardContent>
          </Card>
          {periodo && (
            <RendimientoAcademico periodo={periodo} grado={grado} seccion={seccion} revision={revision}
              abrirSeccion={(anio, siguienteSeccion) => { setGrado(String(anio)); setSeccion(siguienteSeccion); }} />
          )}
        </>
      )}
        </Stack>
      </Box>
  );
}
