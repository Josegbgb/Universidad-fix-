import {
  useEffect,
  useMemo,
  useState,
  useCallback,
  useRef,
  type ReactNode
} from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import Chip from "@mui/material/Chip";
import Alert from "@mui/material/Alert";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import Stack from "@mui/material/Stack";
import Avatar from "@mui/material/Avatar";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import SearchIcon from "@mui/icons-material/Search";
import CloseIcon from "@mui/icons-material/Close";
import TextField from "@mui/material/TextField";
import { esOrientacion, leerNota, literalDeNota, notaLapso } from "@calificaciones";
import { formatearDocumento } from "@documentos";
import Typography from "@mui/material/Typography";
import PrintIcon from "@mui/icons-material/Print";
import LockIcon from "@mui/icons-material/Lock";
import DoneIcon from "@mui/icons-material/Done";
import AddIcon from "@mui/icons-material/Add";
import PowerSettingsNewIcon from "@mui/icons-material/PowerSettingsNew";
import type { Grados } from "@/interfaces/interface";
import { obtenerGrados, obtenerGradosDelPeriodo } from "@/api/grados";
import { CODIGO_PLAN_PLANILLA } from "@/api/planesEstudio";


import Snackbar from "@mui/material/Snackbar";
import {
  activarPeriodo,
  cerrarRevisionPeriodo,
  crearPeriodo,
  obtenerPeriodos,
  obtenerResumenPeriodo,
  type FasePeriodo,
  type PeriodoEscolar,
  type PeriodoResumen,
  abrirRevisionEspecial,
} from "@/api/periodos";
import {
  cerrarFinalizacion,
  obtenerEstudiantesFinalizacion,
  type EstudianteFinalizacion,
} from "@/api/finalizacion";
import {
  obtenerEstudiantesRevision,
  registrarNotaRevision,
  type EstudianteRevision,
  type MateriaRevision,
} from "@/api/revision";
import {
  cerrarFasePendiente,
  obtenerEstudiantesPendientes,
  registrarNotaPendiente,
  type EstudiantePendiente,
  type MateriaPendiente,
} from "@/api/pendientes";
import type { PlanillaFasePendiente } from "@/api/planilla";
import {
  exportarPlanillaPeriodo,
  exportarPlanillasPeriodoMasivo,
  getMensajeErrorExportacion,
  type PeriodReportRequest,
} from "@/utils/periodReportExport";

type AcademicMode = "finalizacion" | "revision" | "pendiente";

export type ContextoAcademico = {
  periodo?: PeriodoEscolar;
  grados: Grados[];
  cargandoGrados: boolean;
  errorGrados?: string;
};

type AcademicProcessProps = {
  mode: AcademicMode;
  hideTitle?: boolean;
  allowPeriodCreation?: boolean;
  refreshKey?: number; // Cambio: fuerza recarga de grados
  periodoConsultado?: number;
  onCambiarPeriodo?: (idPeriodo: number) => void;
  renderEncabezado?: (contexto: ContextoAcademico) => ReactNode;
  children?: (contexto: ContextoAcademico) => ReactNode;
};

type EstudianteAcademico =
  | EstudianteFinalizacion
  | EstudianteRevision
  | EstudiantePendiente;

const FILAS_VACIAS: EstudianteAcademico[] = [];

type GradoTrabajo = Grados & {
  total?: number;
};

const PENDIENTE_FASES: Array<{
  value: PlanillaFasePendiente;
  label: string;
}> = [
  { value: "pendiente_oct", label: "Octubre" },
  { value: "pendiente_dic", label: "Diciembre" },
  { value: "pendiente_ene", label: "Enero" },
  { value: "pendiente_jun", label: "Junio" },
];

const TITULOS: Record<AcademicMode, string> = {
  finalizacion: "Finalizacion",
  revision: "Revision",
  pendiente: "Materias Pendientes",
};

function sugerirNombrePeriodo() {
  const hoy = new Date();
  const inicio =
    hoy.getMonth() + 1 >= 10 ? hoy.getFullYear() : hoy.getFullYear() - 1;
  return `${inicio}-${inicio + 1}`;
}

function nombreDesdeFechas(fecha_inicio: string, fecha_fin: string) {
  const anioInicio = fecha_inicio.slice(0, 4);
  const anioFin = fecha_fin.slice(0, 4);
  if (anioInicio && anioFin) return `${anioInicio}-${anioFin}`;
  if (anioInicio) return `${anioInicio}-${Number(anioInicio) + 1}`;
  return sugerirNombrePeriodo();
}

function ordenarGrados(a: GradoTrabajo, b: GradoTrabajo) {
  if (a.anio !== b.anio) return a.anio - b.anio;
  return a.seccion.localeCompare(b.seccion);
}


// Cambio: normaliza texto (sin tildes ni mayúsculas) para el buscador.
function normalizarTexto(valor: unknown) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// Cambio: IN es distinto de sin nota; solo cuenta como "sin nota" si no hay nota ni IN.
function materiaSinNota(materia: {
  nota_obtenida: MateriaRevision["nota_obtenida"];
  inasistente?: number;
}) {
  return (
    !materia.inasistente &&
    (materia.nota_obtenida === null || materia.nota_obtenida === undefined)
  );
}

export default function AcademicProcess({
  mode,
  hideTitle = false,
  allowPeriodCreation = false,
  refreshKey = 0,
  periodoConsultado,
  onCambiarPeriodo,
  renderEncabezado,
  children,
}: AcademicProcessProps) {
  const [periodos, setPeriodos] = useState<PeriodoEscolar[]>([]);
  const [periodoBase, setPeriodoBase] = useState<number | "">("");
  const periodoSeleccionado = periodos.find((p) => p.id === periodoConsultado)
    ?? periodos.find((p) => p.id === periodoBase);
  const periodoId = periodoSeleccionado?.id ?? "";
  const [resumenCargado, setResumen] = useState<PeriodoResumen | null>(null);
  const resumen = resumenCargado?.id === periodoId ? resumenCargado : null;
  const [grados, setGrados] = useState<Grados[]>([]);
  const [gradosHistoricos, setGradosHistoricos] = useState<{ periodo: number; grados: Grados[]; error?: string }>();
  const [gradoId, setGradoId] = useState<number | "">("");
  const [fasePendiente, setFasePendiente] =
    useState<PlanillaFasePendiente>("pendiente_oct");
  const [filasCargadas, setFilasCargadas] = useState<{ periodo: number; filas: EstudianteAcademico[] }>();
  const rows = filasCargadas?.periodo === periodoId ? filasCargadas.filas : FILAS_VACIAS;
  const solicitudFilas = useRef(0);
  const solicitudResumen = useRef(0);
  const [notas, setNotas] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const [errorNota, setErrorNota] = useState("");

  // Cambio: buscador y filtro rápido para cargar notas.
  const [busqueda, setBusqueda] = useState("");
  const [soloSinNota, setSoloSinNota] = useState(false);

  const [nuevoPeriodo, setNuevoPeriodo] = useState({
    nombre: sugerirNombrePeriodo(),
    fecha_inicio: "",
    fecha_fin: "",
  });
  const cargarTrabajo = useCallback(async () => {
    if (!periodoId) return;

    // Solo la última consulta puede actualizar los datos al cambiar de período.
    const solicitud = ++solicitudFilas.current;
    setLoading(true);
    setError("");

    try {
      const filas = mode === "finalizacion" ? await obtenerEstudiantesFinalizacion(periodoId)
        : mode === "revision" ? await obtenerEstudiantesRevision(periodoId)
        : await obtenerEstudiantesPendientes(periodoId, fasePendiente);
      if (solicitud === solicitudFilas.current) {
        setFilasCargadas({ periodo: periodoId, filas });
      }
    } catch (err) {
      if (solicitud === solicitudFilas.current) {
        setFilasCargadas({ periodo: periodoId, filas: [] });
        setError(err instanceof Error ? err.message : "ERROR_CARGA");
      }
    } finally {
      if (solicitud === solicitudFilas.current) setLoading(false);
    }
  }, [periodoId, mode, fasePendiente]);

  useEffect(() => {
    cargarBase();
  }, []);

  useEffect(() => {
    if (!periodoId) return;
    cargarResumen(Number(periodoId));
  }, [periodoId]);

  useEffect(() => {
    void cargarTrabajo();
  }, [cargarTrabajo]);

  // Cambio: recarga los grados cuando se crea, elimina, habilita o deshabilita uno.
  useEffect(() => {
    if (refreshKey === 0) return;
    obtenerGrados()
      .then(setGrados)
      .catch(() => {});
  }, [refreshKey]);

  const consultarHistorico = mode === "finalizacion" && periodoSeleccionado?.cerrado === 1;
  useEffect(() => {
    if (!consultarHistorico || !periodoId) return;
    const controller = new AbortController();
    obtenerGradosDelPeriodo(periodoId, controller.signal).then((grados) => {
      if (!controller.signal.aborted) setGradosHistoricos({ periodo: periodoId, grados });
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setGradosHistoricos({ periodo: periodoId, grados: [], error: error.message });
    });
    return () => controller.abort();
  }, [consultarHistorico, periodoId]);

  const gradosDelPeriodo = gradosHistoricos?.periodo === periodoId ? gradosHistoricos : undefined;
  const gradosDisponibles = useMemo<GradoTrabajo[]>(() => {
    if (mode === "finalizacion") {
      return (consultarHistorico ? gradosDelPeriodo?.grados ?? [] : grados)
        .filter((grado) => grado.seccion.trim().toUpperCase() !== "U")
        .sort(ordenarGrados);
    }

    const agrupados = new Map<number, GradoTrabajo>();
    rows.forEach((estudiante) => {
      const actual = agrupados.get(estudiante.id_grado);
      if (actual) {
        actual.total = (actual.total ?? 0) + 1;
        return;
      }

      // Cambio: Revision/Pendientes solo muestran secciones U con estudiantes.
      agrupados.set(estudiante.id_grado, {
        id: estudiante.id_grado,
        anio: estudiante.anio,
        seccion: estudiante.seccion,
        total: 1,
      });
    });

    return Array.from(agrupados.values()).sort(ordenarGrados);
  }, [consultarHistorico, gradosDelPeriodo, grados, mode, rows]);

  const contexto: ContextoAcademico = {
    periodo: periodoSeleccionado,
    grados: gradosDisponibles,
    cargandoGrados: consultarHistorico && !gradosDelPeriodo,
    errorGrados: consultarHistorico ? gradosDelPeriodo?.error : undefined,
  };

  const rowsVisibles = useMemo(() => {
    if (!gradoId) return [];
    return rows.filter((estudiante) => estudiante.id_grado === gradoId);
  }, [gradoId, rows]);


  // Cambio: filtra los estudiantes del grado por texto y por notas faltantes.
  const rowsFiltradas = useMemo(() => {
    const texto = normalizarTexto(busqueda).trim();

    return rowsVisibles.filter((estudiante) => {
      if (soloSinNota && "materias" in estudiante) {
        if (!estudiante.materias.some((materia) => materiaSinNota(materia))) {
          return false;
        }
      }

      if (!texto) return true;

      const base = normalizarTexto(
        `${estudiante.nombre} ${estudiante.apellido} ${estudiante.cedula}`,
      );
      return texto.split(/\s+/).every((parte) => base.includes(parte));
    });
  }, [rowsVisibles, busqueda, soloSinNota]);

  useEffect(() => {
    if (gradosDisponibles.length === 0) {
      setGradoId("");
      return;
    }

    if (!gradoId || !gradosDisponibles.some((grado) => grado.id === gradoId)) {
      setGradoId(gradosDisponibles[0].id);
    }
  }, [gradosDisponibles, gradoId]);

  useEffect(() => {
    if (!mensaje) return;
    const timer = setTimeout(() => setMensaje(""), 4000);
    return () => clearTimeout(timer);
  }, [mensaje]);

  const faseActual = useMemo(() => {
  const fase = mode === "pendiente" ? fasePendiente : mode;
    // Cambio: si la revision especial esta abierta, es la fase vigente de revision.
    if (mode === "revision") {
      const especial = resumen?.fases.find(
        (item: FasePeriodo) => item.fase === "revision_especial",
      );
      if (especial?.abierta) return especial;
    }
    return resumen?.fases.find((item: FasePeriodo) => item.fase === fase);
  }, [fasePendiente, mode, resumen]);

  const hayPeriodoActivo = periodos.some((periodo) => periodo.activo === 1);
  const faseAbierta = !periodoSeleccionado?.cerrado && Boolean(faseActual?.abierta);
    // Cambio: la planilla oficial solo funciona con el plan 31060 habilitado.
  const planHabilitado = periodoSeleccionado?.codigo_plan === CODIGO_PLAN_PLANILLA;
    const especialFase = resumen?.fases.find(
    (item: FasePeriodo) => item.fase === "revision_especial",
  );
  const revisionEspecialAbierta =
    mode === "revision" && Boolean(especialFase?.abierta);
  const puedeAbrirEspecial =
    mode === "revision" &&
    Boolean(
      resumen?.fases.find((item: FasePeriodo) => item.fase === "revision")
        ?.abierta,
    ) &&
    Boolean(especialFase) &&
    !especialFase?.abierta &&
    !especialFase?.cerrada_at;

  async function cargarBase() {
    setError("");
    setLoading(true);
    try {
      const [periodosData, gradosData] = await Promise.all([
        obtenerPeriodos(),
        obtenerGrados(),
      ]);
      setPeriodos(periodosData);
      setGrados(gradosData);

      const activo = periodosData.find((periodo) => periodo.activo === 1);
      setPeriodoBase((activo ?? periodosData[0])?.id ?? "");
    } catch (err) {
      // Cambio: muestra errores de periodo/auth sin romper el modulo.
      setError(err instanceof Error ? err.message : "ERROR_CARGA_BASE");
    } finally {
      setLoading(false);
    }
  }

  async function crearPeriodoInicial() {
    setLoading(true);
    setMensaje("");
    setError("");
    try {
      // Cambio: crea el periodo manual inicial desde el flujo normal.
      await crearPeriodo({
        nombre: nuevoPeriodo.nombre.trim(),
        fecha_inicio: nuevoPeriodo.fecha_inicio || undefined,
        fecha_fin: nuevoPeriodo.fecha_fin || undefined,
      });
      setMensaje("Periodo escolar creado y activado correctamente.");
      await cargarBase();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ERROR_CREAR_PERIODO");
    } finally {
      setLoading(false);
    }
  }

  async function activarPeriodoActual() {
    if (!periodoId) return;
    setLoading(true);
    setMensaje("");
    setError("");
    try {
      // Cambio: reactiva periodos no cerrados cuando no hay periodo activo.
      await activarPeriodo(Number(periodoId));
      setMensaje("Periodo escolar activado correctamente.");
      await cargarBase();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ERROR_ACTIVAR_PERIODO");
    } finally {
      setLoading(false);
    }
  }

  async function cargarResumen(idPeriodo: number) {
    const solicitud = ++solicitudResumen.current;
    try {
      const datos = await obtenerResumenPeriodo(idPeriodo);
      if (solicitud === solicitudResumen.current) setResumen(datos);
      return datos;
    } catch (err) {
      if (solicitud === solicitudResumen.current) {
        setError(err instanceof Error ? err.message : "ERROR_RESUMEN");
      }
    }
  }

  async function cerrarPeriodo() {
    if (!periodoId) return;
    setLoading(true);
    setMensaje("");
    setError("");
    try {
      if (mode === "finalizacion") await cerrarFinalizacion(Number(periodoId));
      if (mode === "revision") await cerrarRevisionPeriodo(Number(periodoId));
      if (mode === "pendiente") {
        await cerrarFasePendiente(Number(periodoId), fasePendiente);
      }
      const resultado = await cargarResumen(Number(periodoId));
      setMensaje(resultado?.cerrado ? "Período cerrado correctamente." : "Fase cerrada correctamente.");
      await cargarBase();
      await cargarTrabajo();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ERROR_CIERRE");
    } finally {
      setLoading(false);
    }
  }

  async function abrirEspecial() {
    if (!periodoId) return;
    if (
      !window.confirm(
        "¿Abrir la revisión especial? La revisión normal quedará cerrada y solo podrán editarse las materias sin aprobar.",
      )
    ) {
      return;
    }
    setLoading(true);
    setMensaje("");
    setError("");
    try {
      await abrirRevisionEspecial(Number(periodoId));
      await cargarResumen(Number(periodoId));
      setMensaje("Revisión especial abierta correctamente.");
      await cargarTrabajo();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ERROR_REVISION_ESPECIAL");
    } finally {
      setLoading(false);
    }
  }

  function cancelarEdicion(id: number) {
    setNotas((actual) => {
      const copia = { ...actual };
      delete copia[id];
      return copia;
    });
  }



async function guardarNota(
  materia: MateriaRevision | MateriaPendiente,
  valorInput?: string,
): Promise<boolean> {
  const value = valorInput ?? notas[materia.id];

  if (value === undefined || value.trim() === "") {
    return false;
  }

  const literal = esOrientacion(materia.asignatura);
  const nota = leerNota(value, literal);
  if (nota === null) {
    setErrorNota(literal ? "Registra A, B, C, D, E o IN." : "Registra una nota de 0 a 20 o IN.");
    return false;
  }

  setLoading(true);
  setError("");
  setErrorNota("");

  try {
    if (mode === "revision") {
      await registrarNotaRevision(materia.id, nota);
    } else if (mode === "pendiente") {
      await registrarNotaPendiente(materia.id, nota, fasePendiente);
    }

    cancelarEdicion(materia.id);
    await cargarTrabajo();

    return true;
  } catch (err) {
    setError(err instanceof Error ? err.message : "ERROR_NOTA");
    return false;
  } finally {
    setLoading(false);
  }
}



  async function exportar() {
    if (!periodoId || !gradoId) return;
    setError("");

    try {
      // Cambio: exporta historicos y fases actuales usando la plantilla oficial.
      if (mode === "pendiente") {
        await exportarPlanillaPeriodo({
          tipo: "pendiente",
          idPeriodo: Number(periodoId),
          idGrado: Number(gradoId),
          fase: fasePendiente,
        });
        return;
      }

      await exportarPlanillaPeriodo({
        tipo: mode,
        idPeriodo: Number(periodoId),
        idGrado: Number(gradoId),
      });
    } catch (err) {
      setError(getMensajeErrorExportacion(err));
    }
  }
  async function exportarTodo() {
    if (!periodoId || gradosDisponibles.length === 0) return;
    setError("");

    try {
      // Cambio: una planilla por grado de la fase actual, todas en un solo documento.
      const requests: PeriodReportRequest[] = gradosDisponibles.map((grado) =>
        mode === "pendiente"
          ? {
              tipo: "pendiente",
              idPeriodo: Number(periodoId),
              idGrado: grado.id,
              fase: fasePendiente,
            }
          : { tipo: mode, idPeriodo: Number(periodoId), idGrado: grado.id },
      );

      await exportarPlanillasPeriodoMasivo(requests);
    } catch (err) {
      setError(getMensajeErrorExportacion(err));
    }
  }
  return (
    <Box>
      {renderEncabezado?.(contexto)}
      {mode !== "finalizacion" ? renderGradoCards() : null}

      <Stack
        direction={{ xs: "column", md: "row" }}
        spacing={2}
        alignItems={{ xs: "stretch", md: "center" }}
        justifyContent="space-between"
        sx={{ mb: 2 }}
      >
        <Box>
          {hideTitle ? (
            <Typography variant="subtitle1" fontWeight={700}>
              Cierre y exportacion
            </Typography>
          ) : (
            <Typography variant="h5" fontWeight={700}>
              {TITULOS[mode]}
            </Typography>
          )}
          <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
            <Chip
              size="small"
              color={faseAbierta ? "success" : "default"}
              icon={
                faseAbierta ? (
                  <DoneIcon />
                ) : faseActual && !faseActual.cerrada_at ? (
                  <InfoOutlinedIcon />
                ) : (
                  <LockIcon />
                )
              }
              label={
                faseAbierta
                  ? "Abierto"
                  : faseActual && !faseActual.cerrada_at
                  ? "Sin estudiantes"
                  : "Cerrado"
              }
            />
            {periodoSeleccionado?.cerrado ? <Chip size="small" label="Histórico" /> : null}
            {revisionEspecialAbierta ? (
              <Chip size="small" color="warning" label="Revisión especial" />
            ) : null}
          </Stack>
        </Box>

        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
          <FormControl
            size="small"
            sx={{ minWidth: 150 }}
            disabled={periodos.length === 0}
          >
            <InputLabel>Periodo</InputLabel>
            <Select
              label="Periodo"
              value={periodoId}
              onChange={(event) => {
                const id = Number(event.target.value);
                setPeriodoBase(id);
                onCambiarPeriodo?.(id);
              }}
            >
              {periodos.map((periodo) => (
                <MenuItem key={periodo.id} value={periodo.id}>
                  {periodo.nombre}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {!hayPeriodoActivo && periodoSeleccionado?.cerrado === 0 ? (
            <Button
              variant="outlined"
              startIcon={<PowerSettingsNewIcon />}
              disabled={loading}
              onClick={activarPeriodoActual}
            >
              Activar
            </Button>
          ) : null}

          {mode === "pendiente" ? (
            <FormControl size="small" sx={{ minWidth: 140 }}>
              <InputLabel>Fase</InputLabel>
              <Select
                label="Fase"
                value={fasePendiente}
                onChange={(event) =>
                  setFasePendiente(event.target.value as PlanillaFasePendiente)
                }
              >
                {PENDIENTE_FASES.map((fase) => (
                  <MenuItem key={fase.value} value={fase.value}>
                    {fase.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          ) : null}

          <FormControl size="small" sx={{ minWidth: 110 }}>
            <InputLabel>Grado</InputLabel>
            <Select
              label="Grado"
              value={gradosDisponibles.some((grado) => grado.id === gradoId) ? gradoId : ""}
              onChange={(event) => setGradoId(Number(event.target.value))}
            >
              {gradosDisponibles.map((grado) => (
                <MenuItem key={grado.id} value={grado.id}>
                  {grado.anio}
                  {grado.seccion}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {planHabilitado ? (
            <Button
              variant="outlined"
              startIcon={<PrintIcon />}
              disabled={!periodoId || !gradoId}
              onClick={exportar}
            >
              Exportar
            </Button>
          ) : null}
          {planHabilitado ? (
            <Button
              variant="outlined"
              startIcon={<PrintIcon />}
              disabled={!periodoId || gradosDisponibles.length === 0}
              onClick={exportarTodo}
            >
              Exportar todo
            </Button>
          ) : null}
          {puedeAbrirEspecial ? (
            <Button
              variant="outlined"
              color="warning"
              disabled={loading}
              onClick={abrirEspecial}
            >
              Revisión especial
            </Button>
          ) : null}
          <Button
            variant="contained"
            color="primary"
            disabled={!periodoId || !faseAbierta || loading}
            onClick={cerrarPeriodo}
          >
            Cerrar Periodo
          </Button>
        </Stack>
      </Stack>

      {periodos.length === 0 && allowPeriodCreation ? (
        <Box
          sx={{
            mb: 2,
            p: 2,
            border: "1px solid",
            borderColor: "warning.light",
            borderRadius: 1,
            bgcolor: "background.paper",
          }}
        >
          <Alert severity="warning" sx={{ mb: 2 }}>
            Debe crear un periodo escolar activo antes de continuar.
          </Alert>
          <Stack direction={{ xs: "column", md: "row" }} spacing={1}>
            <TextField
              size="small"
              label="Periodo escolar"
              value={nuevoPeriodo.nombre}
              InputProps={{ readOnly: true }}
              helperText="Se genera con las fechas"
            />
            <TextField
              size="small"
              type="date"
              label="Fecha inicio"
              value={nuevoPeriodo.fecha_inicio}
              InputLabelProps={{ shrink: true }}
              onChange={(event) => {
                const fecha_inicio = event.target.value;
                setNuevoPeriodo((current) => ({
                  ...current,
                  fecha_inicio,
                  nombre: nombreDesdeFechas(fecha_inicio, current.fecha_fin),
                }));
              }}
            />
            <TextField
              size="small"
              type="date"
              label="Fecha fin"
              value={nuevoPeriodo.fecha_fin}
              InputLabelProps={{ shrink: true }}
              onChange={(event) => {
                const fecha_fin = event.target.value;
                setNuevoPeriodo((current) => ({
                  ...current,
                  fecha_fin,
                  nombre: nombreDesdeFechas(current.fecha_inicio, fecha_fin),
                }));
              }}
            />
            <Button
            style={{ maxHeight: 40 }}
              variant="contained"
              startIcon={<AddIcon />}
              disabled={loading || !nuevoPeriodo.nombre.trim()}
              onClick={crearPeriodoInicial}
            >
              Crear periodo
            </Button>
          </Stack>
        </Box>
      ) : null}

      {periodos.length === 0 && !allowPeriodCreation ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Debe crear el periodo escolar desde el modulo de Grados antes de usar
          esta fase.
        </Alert>
      ) : null}

      {periodos.length > 0 && !hayPeriodoActivo ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Debe activar un periodo escolar no cerrado antes de continuar.
        </Alert>
      ) : null}

      {mensaje ? (
        <Typography color="success.main" sx={{ mb: 1 }}>
          {mensaje}
        </Typography>
      ) : null}
      {error ? (
        <Typography color="error" sx={{ mb: 1 }}>
          {error}
        </Typography>
      ) : null}

      {children?.(contexto)}

      {/* Cambio: buscador + filtro rápido */}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1.5}
        alignItems={{ xs: "stretch", sm: "center" }}
        sx={{ mb: 2 }}
      >
        <TextField
          size="small"
          placeholder="Buscar por nombre, apellido o cédula"
          value={busqueda}
          onChange={(event) => setBusqueda(event.target.value)}
          sx={{ width: { xs: "100%", sm: 380 } }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
            endAdornment: busqueda ? (
              <InputAdornment position="end">
                <IconButton size="small" onClick={() => setBusqueda("")}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </InputAdornment>
            ) : null,
          }}
        />
        {mode !== "finalizacion" ? (
          <Chip
            clickable
            color={soloSinNota ? "primary" : "default"}
            variant={soloSinNota ? "filled" : "outlined"}
            label="Solo con notas por cargar"
            onClick={() => setSoloSinNota((actual) => !actual)}
          />
        ) : null}
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ ml: { sm: "auto" } }}
        >
          {rowsFiltradas.length} de {rowsVisibles.length} estudiantes
        </Typography>
      </Stack>

      {/* Cambio: una tarjeta por estudiante, con materias en grilla uniforme */}
      <Stack spacing={2}>
        {rowsFiltradas.map((estudiante) => {
          const estado = estadoEstudiante(estudiante);
          return (
            <Box
              key={estudiante.id_estudiante}
              sx={{
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 2,
                p: 2,
                bgcolor: "background.paper",
              }}
            >
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                flexWrap="wrap"
                gap={1}
                sx={{ mb: "materias" in estudiante ? 2 : 0 }}
              >
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Avatar
                    sx={{
                      width: 38,
                      height: 38,
                      fontSize: 14,
                      fontWeight: 700,
                      bgcolor: "primary.main",
                      color: "primary.contrastText",
                    }}
                  >
                    {`${estudiante.apellido?.[0] ?? ""}${estudiante.nombre?.[0] ?? ""}`.toUpperCase()}
                  </Avatar>
                  <Box>
                    <Typography fontWeight={700}>
                      {estudiante.apellido} {estudiante.nombre}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {formatearDocumento(estudiante.cedula)}
                    </Typography>
                  </Box>
                </Stack>

                <Stack direction="row" spacing={1} alignItems="center">
                  {renderProgreso(estudiante)}
                  <Chip
                    size="small"
                    variant="outlined"
                    label={estado}
                    color={colorEstado(estado)}
                  />
                </Stack>
              </Stack>

              {renderMaterias(estudiante)}
            </Box>
          );
        })}

        {rowsFiltradas.length === 0 ? (
          <Box
            sx={{
              textAlign: "center",
              py: 6,
              border: "1px dashed",
              borderColor: "divider",
              borderRadius: 2,
            }}
          >
            <Typography color="text.secondary">
              {loading
                ? "Cargando..."
                : busqueda || soloSinNota
                  ? "Ningún estudiante coincide con el filtro"
                  : "Sin registros"}
            </Typography>
          </Box>
        ) : null}
      </Stack>
      <Snackbar
        open={Boolean(errorNota)}
        autoHideDuration={3000}
        onClose={() => setErrorNota("")}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity="error"
          variant="outlined"
          sx={{ width: "100%", bgcolor: "background.paper" }}
        >
          {errorNota}
        </Alert>
      </Snackbar>
    </Box>
  );

  function renderGradoCards() {
    if (gradosDisponibles.length === 0) {
      return (
        <Alert severity="info" sx={{ mb: 3 }}>
          No hay estudiantes registrados para esta fase en el periodo
          seleccionado.
        </Alert>
      );
    }

    return (
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
          gap: 2,
          mb: 3,
        }}
      ></Box>
    );
  }

  function estadoEstudiante(estudiante: EstudianteAcademico) {
    if ("estado" in estudiante && estudiante.estado) return estudiante.estado;
    if (!("materias" in estudiante)) return "Por evaluar";
    if (estudiante.materias.length === 0) return "Sin materias pendientes";
    return mode === "revision" ? "En revision" : "Con materias pendientes";
  }

   // Cambio: color del chip de estado.
  function colorEstado(estado: string) {
    if (estado === "Reprobado") return "error";
    if (estado === "Aprobado con materias pendientes") return "warning";
    if (estado.startsWith("Aprobado")) return "success";
    return "default";
  }

  // Cambio: contador de materias con nota por estudiante.
  function renderProgreso(estudiante: EstudianteAcademico) {
    if (!("materias" in estudiante) || estudiante.materias.length === 0) {
      return null;
    }
    const total = estudiante.materias.length;
    const conNota = estudiante.materias.filter(
      (materia) => !materiaSinNota(materia),
    ).length;

    return (
      <Chip
        size="small"
        variant="outlined"
        color={conNota === total ? "success" : "default"}
        label={`${conNota}/${total} con nota`}
      />
    );
  }

  function renderMaterias(estudiante: EstudianteAcademico) {
    if (!("materias" in estudiante)) return null;
    if (estudiante.materias.length === 0) return null;

    // Cambio: grilla uniforme; el input siempre queda alineado a la derecha.
    return (
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
          gap: 1.5,
        }}
      >
        {estudiante.materias.map((materia) => {
          const literal = esOrientacion(materia.asignatura);
          const calificacion = literal ? literalDeNota(materia.nota_obtenida) : notaLapso(materia.nota_obtenida);
          const notaGuardada = materia.inasistente
            ? "IN"
            : String(calificacion ?? "");
          const colorBorde = materia.aprobada
            ? "success.main"
            : materiaSinNota(materia)
              ? "divider"
              : "error.main";
          const bloqueada =
            !faseAbierta ||
            (revisionEspecialAbierta && Boolean(materia.aprobada));

          return (
            <Box
              key={materia.id}
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1.5,
                px: 1.5,
                py: 1,
                minHeight: 56,
                borderRadius: 1.5,
                border: "1px solid",
                borderColor: "divider",
                borderLeft: "4px solid",
                borderLeftColor: colorBorde,
                opacity: bloqueada ? 0.6 : 1,
              }}
            >
              <Typography
                variant="body2"
                fontWeight={600}
                sx={{ flex: 1, minWidth: 0, wordBreak: "break-word" }}
              >
                {materia.asignatura}
              </Typography>
              <TextField
                size="small"
                placeholder={literal ? "Letra o IN" : "Nota o IN"}
                value={notas[materia.id] ?? notaGuardada}
                disabled={bloqueada}
                onChange={(event) =>
                  setNotas((current) => ({
                    ...current,
                    [materia.id]: event.target.value,
                  }))
                }
                onFocus={(event) => event.target.select()}
              


onKeyDown={async (event) => {
  if (event.key !== "Enter" && event.key !== "Tab") {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelarEdicion(materia.id);
    }
    return;
  }

  event.preventDefault();

  // MUI puede tipar currentTarget como HTMLDivElement.
  // El input real está en target.
  const actual = event.target;

  if (!(actual instanceof HTMLInputElement)) return;

  const inputs = Array.from(
    document.querySelectorAll<HTMLInputElement>(
      "input[data-nota]:not(:disabled)",
    ),
  );

  const indice = inputs.indexOf(actual);

  if (indice === -1) return;

  const direccion = event.key === "Tab" && event.shiftKey ? -1 : 1;

  const siguienteIndice = indice + direccion;

  const guardado = await guardarNota(materia, actual.value);

  if (!guardado) return;

  // Volvemos a consultar porque cargarTrabajo actualiza las filas.
  const inputsActualizados = Array.from(
    document.querySelectorAll<HTMLInputElement>(
      "input[data-nota]:not(:disabled)",
    ),
  );

  inputsActualizados[siguienteIndice]?.focus();
}}



               
                inputProps={{
                  maxLength: 5,
                  "data-nota": "1",
                  style: { textAlign: "center" },
                }}
                sx={{ width: 96, flexShrink: 0 }}
              />
            </Box>
          );
        })}
      </Box>
    );
  }
}
