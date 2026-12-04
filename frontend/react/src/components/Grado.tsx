import { Link, useSearchParams } from "react-router-dom";
import { Button } from "react-bootstrap";
import { formatearDocumento } from "@documentos";
import { AlertDemo } from "./Alert";
import { forwardRef, useCallback, useState, useEffect, type ReactElement, type Ref } from "react";
import Dialog from "@mui/material/Dialog";
import Zoom from "@mui/material/Zoom";
import type { TransitionProps } from "@mui/material/transitions";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import SearchIcon from "@mui/icons-material/Search";
import EditIcon from "@mui/icons-material/Edit";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import PersonRemoveIcon from "@mui/icons-material/PersonRemove";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import UndoIcon from "@mui/icons-material/Undo";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import {
  obtenerMatriculaGrado,
  eliminar_rel_estudiante_grado,
} from "../api/estudiantes";
import { obtenerPeriodoActivo, obtenerPeriodoPorId, type PeriodoEscolar } from "@/api/periodos";
import { obtenerOrientador, obtenerSabanaGrado, type DocenteOrientador, type SabanaGrado } from "@/api/ProfesoresPonerNotas";
import { fetchWithAuth } from "@/api/apiClient";
import type { Estudiantes } from "@/interfaces/interface";

import { DisponiblesAgregar } from "./DisponiblesAgregar";
import { SortableTable } from "./ui/Table";
import ButtonMUI from "@mui/material/Button";
import { OptionsModal } from "./ui/BasicModal";
import BasicModal from "./ui/AgregarEstudianteComponent";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import Typography from "@mui/material/Typography";
import { TablaNotasAdmin } from "./TablaNotaAdmin";
import { DocenteOrientadorControl } from "./DocenteOrientador";
import GenerarBoletines from "./GenerarBoletines";

//
//

// Cambio: la sabana se expande como pantalla completa.
const TransicionSabana = forwardRef(function TransicionSabana(
  props: TransitionProps & { children: ReactElement<any> },
  ref: Ref<unknown>,
) {
  return <Zoom ref={ref} {...props} timeout={{ enter: 350, exit: 250 }} />;
});
//
export default function Grado() {
  const [parametros] = useSearchParams();
  // Cambiar de período o grado descarta los datos, notas abiertas y modales de la consulta anterior.
  return <DetalleGrado
    key={parametros.toString()}
    anio={Number(parametros.get("anio"))}
    seccion={parametros.get("seccion") ?? ""}
    id_grado={Number(parametros.get("id"))}
    idPeriodoSolicitado={parametros.get("periodo")}
  />;
}

function DetalleGrado({ anio, seccion, id_grado, idPeriodoSolicitado }: {
  anio: number;
  seccion: string;
  id_grado: number;
  idPeriodoSolicitado: string | null;
}) {
  const [view, setView] = useState<"estudiantes" | "notas">("estudiantes");
  const [periodo, setPeriodo] = useState<PeriodoEscolar | null>(null);
  const [errorPeriodo, setErrorPeriodo] = useState("");
  const [confirmarCambioGrado, setConfirmarCambioGrado] = useState<{
    id_estudiante: number;
    id_grado_nuevo: number;
    id_relacion: number;
    mismoAnio: boolean;
    gradoTexto: string;
  } | null>(null);
  // Nuevos estados para el flujo de cambio de grado
  const [confirmarNotasModal, setConfirmarNotasModal] = useState<{
    id_estudiante: number;
    id_grado_nuevo: number;
    id_relacion: number; // Necesitamos el ID de la relación (est.id)
  } | null>(null);
  const [loadingCambioGrado, setLoadingCambioGrado] = useState(false);
  const [showRetirar, setShowRetirar] = useState<number | null>(null);
  const [lapsoRetiro, setLapsoRetiro] = useState<number | "">("");
  const [errorRetiro, setErrorRetiro] = useState("");
  const [retirando, setRetirando] = useState(false);
  const [actualizarGrado, setShowActualizarGrado] = useState<number | null>(
    null,
  );

  const [estudiantes, setEstudiantes] = useState<Estudiantes[]>([]);
  const [cargandoMatricula, setCargandoMatricula] = useState(true);
  const [errorMatricula, setErrorMatricula] = useState("");

  const [showAlert, setShowAlert] = useState<
    "" | "agregar" | "eliminar" | "actualizar"
  >("");
  const [openModal, setOpenModal] = useState(false);
  const [loadingPromover, setLoadingPromover] = useState<number | null>(null);
  const [errorPromover, setErrorPromover] = useState<string>("");
  const [confirmPromover, setConfirmPromover] = useState<number | null>(null);
  const [confirmRevertir, setConfirmRevertir] = useState<number | null>(null);
  const [loadingRevertir, setLoadingRevertir] = useState<number | null>(null);
  const [errorRevertir, setErrorRevertir] = useState<string>("");

  const revertirPromocion = async (id_estudiante: number) => {
    try {
      setLoadingRevertir(id_estudiante);
      const res = await fetchWithAuth(
        `http://localhost:1234/promociones/promocion/revertir/${id_estudiante}`,
        { method: "POST" },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.body?.error || "Error al revertir");
      cargar();
      setConfirmRevertir(null);
    } catch (err: any) {
      setErrorRevertir(err.message);
    } finally {
      setLoadingRevertir(null);
    }
  };
  const [notasData, setNotasData] = useState<SabanaGrado | null>(null);
  const [loadingNotas, setLoadingNotas] = useState(false);
  const [errorNotas, setErrorNotas] = useState("");
  const [orientador, setOrientador] = useState<DocenteOrientador | null>();
  const [errorOrientador, setErrorOrientador] = useState("");
  const idPeriodo = periodo?.id;
  const puedeEditar = Boolean(periodo?.activo && !periodo.cerrado && !notasData?.soloLectura);

  useEffect(() => {
    if (!idPeriodo) return;
    let vigente = true;
    obtenerOrientador(id_grado, idPeriodo).then((docente) => {
      if (vigente) setOrientador(docente);
    }).catch(() => {
      if (vigente) setErrorOrientador("No se pudo consultar el docente orientador.");
    });
    return () => { vigente = false; };
  }, [id_grado, idPeriodo]);

  function actualizarOrientador(docente: DocenteOrientador) {
    setErrorOrientador("");
    setOrientador(docente);
    setNotasData((sabana) => sabana && { ...sabana, orientador: docente });
  }

  const promoverEstudiante = async (id_estudiante: number) => {
    try {
      setLoadingPromover(id_estudiante);
      const res = await fetchWithAuth(
        `http://localhost:1234/promociones/promocion/promover/${id_estudiante}`,
        {
          method: "POST",
        },
      );
      const data = await res.json();
      if (!res.ok)
        throw new Error(
          data.body?.error || data.data?.error || "Error al promover",
        );
      cargar();
      setConfirmPromover(null);
    } catch (err: any) {
      setErrorPromover(err.message);
    } finally {
      setLoadingPromover(null);
    }
  };
  const cargarNotas = useCallback(async (silencioso = false) => {
    if (!idPeriodo) return;
    try {
      // Al guardar una nota se refrescan los datos con la sábana abierta para conservar su desplazamiento.
      if (!silencioso) setLoadingNotas(true);
      setErrorNotas("");
      setNotasData(await obtenerSabanaGrado(id_grado, idPeriodo));
    } catch {
      setErrorNotas("No se pudo cargar la sábana de notas.");
    } finally {
      if (!silencioso) setLoadingNotas(false);
    }
  }, [id_grado, idPeriodo]);
  useEffect(() => {
    if (view === "notas") {
      void cargarNotas();
    }
  }, [view, cargarNotas]);
  //
  // Función centralizada para ejecutar el cambio de grado
  const ejecutarCambioDeGrado = async (
    id_estudiante: number,
    id_grado_nuevo: number,
    id_relacion: number,
    preservarNotas: boolean,
  ) => {
    try {
      setLoadingCambioGrado(true);
      await fetch(
        `http://localhost:1234/relacion_estudiante_grados/${id_relacion}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id_estudiante: id_estudiante,
            id_grado: id_grado_nuevo,
            preservarNotas,
          }),
        },
      );

      // Limpiar estados y recargar
      setShowActualizarGrado(null);
      setConfirmarNotasModal(null);
      cargar();
      setShowAlert("actualizar");
    } catch (error) {
      console.log(error);
      // Aquí podrías agregar un estado para mostrar el error en el modal si quieres
    } finally {
      setLoadingCambioGrado(false);
    }
  };
  //
  //
  const cargar = useCallback(async () => {
    if (!idPeriodo) return;
    try {
      setErrorMatricula("");
      setEstudiantes(await obtenerMatriculaGrado(id_grado, idPeriodo));
    } catch {
      setErrorMatricula("No se pudo consultar la matrícula del grado.");
    } finally {
      setCargandoMatricula(false);
    }
  }, [id_grado, idPeriodo]);

  async function eliminarRelGradoEstudiante(id: number) {
    if (!lapsoRetiro || !idPeriodo) return;
    setRetirando(true);
    setErrorRetiro("");
    try {
      await eliminar_rel_estudiante_grado(id, id_grado, idPeriodo, lapsoRetiro);
      await cargar();
      setShowAlert("eliminar");
      setShowRetirar(null);
    } catch (error) {
      setErrorRetiro(error instanceof Error ? error.message : "No se pudo registrar el retiro.");
    } finally {
      setRetirando(false);
    }
  }

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    const consulta = idPeriodoSolicitado === null
      ? obtenerPeriodoActivo()
      : obtenerPeriodoPorId(Number(idPeriodoSolicitado));
    consulta.then(setPeriodo).catch(() => {
      setErrorPeriodo(idPeriodoSolicitado === null
        ? "Debe existir un período escolar activo para consultar el grado."
        : "No se pudo consultar el período escolar seleccionado.");
    });
  }, [idPeriodoSolicitado]);

  // ✅ Tipo para las filas de la tabla
  type FilaEstudiante = {
    nombre: string;
    apellido: string;
    cedula: string;
    telefono: string;
    correo: string;
    lugar_nacimiento: string;
    entidad_federal: string;
    acciones: React.ReactNode;
  };

  // ✅ Columnas con tipo keyof FilaEstudiante
  const columnas: {
    label: string;
    key: keyof FilaEstudiante;
    sortable?: boolean;
    width?: number;
    minWidth?: number;
  }[] = [
    { label: "Nombre", key: "nombre", sortable: true },
    { label: "Apellido", key: "apellido", sortable: true },
    { label: "Documento", key: "cedula", sortable: true, minWidth: 140 },
    { label: "Telefono", key: "telefono", sortable: true },
    { label: "Correo", key: "correo", sortable: true },
    // Cambio: muestra datos oficiales del estudiante dentro del grado.
    { label: "Lugar de nacimiento", key: "lugar_nacimiento", sortable: true },
    { label: "Entidad Federal", key: "entidad_federal", sortable: true },
  ];
  if (puedeEditar) columnas.push({ label: "Opciones", key: "acciones", width: 240, minWidth: 240 });

  // ✅ Filas según los estudiantes
  const filas: FilaEstudiante[] = estudiantes.map((est) => ({
    nombre: est.nombre,
    apellido: est.apellido,
    cedula: formatearDocumento(est.cedula),
    telefono: est.telefono,
    correo: est.correo,
    lugar_nacimiento: est.lugar_nacimiento || "-",
    entidad_federal: est.entidad_federal || "-",
    acciones: puedeEditar ? (
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "center",
          gap: "2px",
          width: "100%",
          maxWidth: "100%",
          boxSizing: "border-box",
        }}
      >
        {/* EDITAR */}
        <Tooltip title="Editar estudiante">
          <span>
            <BasicModal
              btnText={<EditIcon />}
              title="Editar estudiante"
              onSuccess={() => cargar()}
              id_estudiante={est.id_estudiante}
              nombre={est.nombre}
              apellido={est.apellido}
              cedula={est.cedula}
              correo={est.correo}
              telefono={est.telefono}
              lugar_nacimiento={est.lugar_nacimiento}
              entidad_federal={est.entidad_federal}
              sexo={est.sexo}
              fecha_nacimiento={est.fecha_nacimiento}
              id_grado={id_grado}
              buttonProps={{
                size: "medium",
                color: "primary",
                sx: { minWidth: 0, p: 0.75 },
              }}
            />
          </span>
        </Tooltip>

        {/* CAMBIAR DE GRADO */}
        <Tooltip title="Cambiar de grado">
          <IconButton
            color="info"
            onClick={() => {
              setShowActualizarGrado(est.id_estudiante), console.log(est);
            }}
          >
            <SwapHorizIcon />
          </IconButton>
        </Tooltip>

        {/* RETIRAR */}
        <Tooltip title="Retirar del grado">
          <IconButton
            color="error"
            onClick={() => {
              setLapsoRetiro("");
              setErrorRetiro("");
              setShowRetirar(est.id_estudiante);
            }}
          >
            <PersonRemoveIcon />
          </IconButton>
        </Tooltip>

        {/* PROMOVER */}
        <Tooltip title="Finalizar año / promover">
          <IconButton
            color="success"
            onClick={() => setConfirmPromover(est.id_estudiante)}
          >
            <TrendingUpIcon />
          </IconButton>
        </Tooltip>

        {/* REVERTIR */}
        <Tooltip title="Revertir promoción">
          <IconButton
            color="warning"
            onClick={() => setConfirmRevertir(est.id_estudiante)}
          >
            <UndoIcon />
          </IconButton>
        </Tooltip>
        {/* MODAL RETIRAR */}
        <OptionsModal
          title={`Retirar estudiante de ${anio} - ${seccion.toUpperCase()}`}
          open={showRetirar === est.id_estudiante}
          onClose={() => setShowRetirar(null)}
          content={
            <Box sx={{ p: 2 }}>
              <Typography sx={{ mb: 2 }}>El retiro quedará registrado en la sábana de esta sección.</Typography>
              <TextField select label="Lapso del retiro" value={lapsoRetiro} size="small" fullWidth
                onChange={(event) => setLapsoRetiro(Number(event.target.value))}>
                {[1, 2, 3].map((lapso) => <MenuItem key={lapso} value={lapso}>Lapso {lapso}</MenuItem>)}
              </TextField>
              {errorRetiro && <Typography role="alert" color="error">{errorRetiro}</Typography>}
            </Box>
          }
          optionalBtn={
            <Button
              variant="danger"
              disabled={!lapsoRetiro || retirando}
              onClick={() => void eliminarRelGradoEstudiante(est.id_estudiante)}
            >
              Retirar
            </Button>
          }
        />

        {/* MODAL PROMOVER */}
        <OptionsModal
          open={confirmPromover === est.id_estudiante}
          onClose={() => {
            setConfirmPromover(null);
            setErrorPromover("");
          }}
          title={`Finalizar año escolar para ${est.nombre} ${est.apellido}`}
          content={
            <div style={{ padding: 10, textAlign: "center" }}>
              <p>
                Al finalizar el año escolar para {est.nombre} {est.apellido}{" "}
                estaria siendo promovido al siguiente año si cumple con el
                minimo exigido en todas las asignaturas. De no ser asi,
                repetiria el año actual.
              </p>
              <br />
              <p>
                <strong>¿Desea continuar?</strong>
              </p>
              {errorPromover && <p style={{ color: "red" }}>{errorPromover}</p>}
            </div>
          }
          optionalBtn={
            <Button
              variant="success"
              disabled={loadingPromover === est.id_estudiante}
              onClick={() => promoverEstudiante(est.id_estudiante)}
            >
              {loadingPromover === est.id_estudiante
                ? "Promoviendo..."
                : "Confirmar"}
            </Button>
          }
        />

        {/* MODAL REVERTIR */}
        <OptionsModal
          open={confirmRevertir === est.id_estudiante}
          onClose={() => {
            setConfirmRevertir(null);
            setErrorRevertir("");
          }}
          title="Revertir promoción"
          content={
            <div style={{ padding: 10, textAlign: "center" }}>
              <p>
                ¿Revertir la promoción de{" "}
                <strong>
                  {est.nombre} {est.apellido}
                </strong>
                ?
              </p>
              <br />
              <p>
                Al aceptar el estudiante regresara a su año escolar anterior
              </p>
              {errorRevertir && <p style={{ color: "red" }}>{errorRevertir}</p>}
            </div>
          }
          optionalBtn={
            <Button
              variant="warning"
              disabled={loadingRevertir === est.id_estudiante}
              onClick={() => revertirPromocion(est.id_estudiante)}
            >
              {loadingRevertir === est.id_estudiante
                ? "Revirtiendo..."
                : "Confirmar"}
            </Button>
          }
        />
        {/* MODAL ACTUALIZAR GRADO */}
        {/* MODAL ACTUALIZAR GRADO */}
        <OptionsModal
          title={`Actualizar grado del estudiante ${est.nombre} ${est.apellido}`}
          open={actualizarGrado === est.id_estudiante}
          onClose={() => setShowActualizarGrado(null)}
          content={
            <Box sx={{ p: 2 }}>
              <Typography
                variant="body2"
                sx={{ color: "text.secondary", mb: 3, textAlign: "center" }}
              >
                Selecciona el nuevo grado y sección para este estudiante.
              </Typography>

              {/* 🔥 USAMOS TU COMPONENTE */}
              <DisponiblesAgregar
                endPoint="http://localhost:1234/grado"
                id_componente={est.id_estudiante}
                onSuccess={() => {
                  setShowActualizarGrado(null);
                  cargar();
                  setShowAlert("actualizar");
                }}
                mode="grados"
                displayText={(grado) =>
                  `${grado.anio}° - Sección ${grado.seccion.toUpperCase()}`
                }
                onItemSelected={async (
                  id_grado_nuevo,
                  id_estudiante_actual,
                ) => {
                  try {
                    const resGrados = await fetch(
                      "http://localhost:1234/grado",
                    );
                    const grados = await resGrados.json();
                    const gradoSeleccionado = grados.find(
                      (g: any) => g.id === id_grado_nuevo,
                    );
                    const mismoAnio = gradoSeleccionado.anio === anio;
                    const gradoTexto = `${gradoSeleccionado.anio}° - Sección ${gradoSeleccionado.seccion.toUpperCase()}`;

                    // ✅ Solo guardar la información y cerrar el modal de selección
                    setConfirmarCambioGrado({
                      id_estudiante: id_estudiante_actual,
                      id_grado_nuevo,
                      id_relacion: est.id,
                      mismoAnio,
                      gradoTexto,
                    });
                    setShowActualizarGrado(null); // cerrar modal de selección
                  } catch (error) {
                    console.log(error);
                  }
                }}
              />
            </Box>
          }
        />
      </div>
    ) : null,
  }));

  const indicadorPeriodo = periodo && <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mt: 0.5 }}>
    <Chip size="small" label={`Período ${periodo.nombre}`} />
    {!puedeEditar && <Chip size="small" variant="outlined" label={periodo.cerrado ? "Cerrado · Solo lectura" : "Solo lectura"} />}
  </Box>;

  return (
    <>
      {/* ===== TOOLBAR MEJORADA ===== */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          flexWrap: "wrap",
          mb: 4,
          pb: 2,
          borderBottom: "2px solid",
          borderColor: "divider",
        }}
      >
        <ButtonMUI component={Link} to={`/admin/dashboard/grados${idPeriodo ? `?periodo=${idPeriodo}` : ""}`} startIcon={<ArrowBackIcon />} sx={{ textTransform: "none" }}>
          Grados
        </ButtonMUI>
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="h5" fontWeight="bold">
            {`Año ${anio} - Sección ${seccion.toUpperCase()}`}
          </Typography>
          {indicadorPeriodo}
          {idPeriodo && orientador !== undefined && <DocenteOrientadorControl idGrado={id_grado} idPeriodo={idPeriodo}
            orientador={orientador} soloLectura={!puedeEditar} onGuardado={actualizarOrientador} />}
          {errorOrientador && <Typography role="alert" color="error" variant="body2">{errorOrientador}</Typography>}
        </Box>
        {puedeEditar && <>
        {idPeriodo && seccion.toUpperCase() !== "U" && <GenerarBoletines idGrado={id_grado} idPeriodo={idPeriodo}
          estudiantes={estudiantes} orientadorAsignado={orientador === undefined ? undefined : Boolean(orientador)} />}
        <BasicModal
          btnText="Agregar estudiante"
          title="Formulario para crear y agregar estudiante"
          id_grado={id_grado} // Pasa el id_grado real
          onSuccess={() => {
            cargar();
          }}
        />
        <ButtonMUI
          onClick={() => setOpenModal(true)}
          size="medium"
          variant="contained"
          startIcon={<SearchIcon />}
          sx={{
            borderRadius: 2,
            textTransform: "none",
            fontWeight: 500,
            boxShadow: 2,
            "&:hover": {
              transform: "translateY(-2px)",
              boxShadow: 4,
            },
            transition: "transform 0.2s",
          }}
        >
          Buscar
        </ButtonMUI>
        </>}
        <ToggleButtonGroup
          value={view}
          exclusive
          onChange={(_, newView) => {
            if (newView !== null) setView(newView);
          }}
          size="small"
        >
          <ToggleButton value="estudiantes">Estudiantes</ToggleButton>
          <ToggleButton value="notas" disabled={!periodo}>Notas</ToggleButton>
        </ToggleButtonGroup>
        {/* Modales y alertas exactamente iguales */}
      </Box>
      {/* El contenedor ensancha solo la lista de estudiantes de este año y sección. */}
      {errorPeriodo || errorMatricula ? (
        <Typography role="alert" color="error" textAlign="center">{errorPeriodo || errorMatricula}</Typography>
      ) : cargandoMatricula ? (
        <Typography color="text.secondary" textAlign="center">Cargando estudiantes…</Typography>
      ) : estudiantes.length === 0 ? (
        <Box
          sx={{
            textAlign: "center",
            py: 8,
            px: 2,
            bgcolor: "background.paper",
            borderRadius: 2,

            borderColor: "divider",
          }}
        >
          <Typography variant="h6" color="text.secondary" gutterBottom>
            No hay estudiantes registrados en {anio} - {seccion.toUpperCase()} para este período
          </Typography>
          {puedeEditar && <Typography variant="body2" color="text.secondary">
            Utiliza el botón "Agregar estudiante" o "Buscar" para inscribir
            estudiantes.
          </Typography>}
        </Box>
       ) : (
        <Box sx={{ width: { xs: "100%", lg: "90%" }, minWidth: 0, mx: "auto" }}>
          <SortableTable<FilaEstudiante>
            columns={columnas}
            rows={filas}
            responsive
          />
        </Box>
      )}

      {/* Cambio: sabana a pantalla completa por encima de todo el sistema */}
      <Dialog
        fullScreen
        open={view === "notas"}
        onClose={() => setView("estudiantes")}
        slots={{ transition: TransicionSabana }}
        // El fondo y la superficie siguen el tema durante la expansión.
        sx={{ "& .MuiBackdrop-root": { bgcolor: "background.default" } }}
        slotProps={{
          paper: { sx: { bgcolor: "background.default", backgroundImage: "none", color: "text.primary", overflow: "hidden" } },
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 2,
            flexWrap: "wrap",
            px: 3,
            py: 2,
            borderBottom: "2px solid",
            borderColor: "divider",
          }}
        >
          <ButtonMUI
            variant="outlined"
            startIcon={<ArrowBackIcon />}
            onClick={() => setView("estudiantes")}
            sx={{ textTransform: "none", borderRadius: 2 }}
          >
            Estudiantes
          </ButtonMUI>
          <Box>
            <Typography variant="h5" fontWeight="bold">
              {`Año ${anio} - Sección ${seccion.toUpperCase()}`}
            </Typography>
            {indicadorPeriodo}
          </Box>
        </Box>

        {/* La altura disponible del diálogo delimita el área de desplazamiento de la sábana. */}
        <Box sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", p: 2 }}>
          {errorNotas && (
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 1 }}>
              <Typography role="alert" color="error">{errorNotas}</Typography>
              <ButtonMUI onClick={() => void cargarNotas(Boolean(notasData))}>Reintentar</ButtonMUI>
            </Box>
          )}
          {loadingNotas ? (
            <Typography color="text.secondary" textAlign="center">
              Cargando notas...
            </Typography>
          ) : notasData && periodo && (
            <TablaNotasAdmin
              idGrado={id_grado}
              idPeriodo={periodo.id}
              key={id_grado}
              data={notasData}
              grado={`${anio}.º ${seccion?.toUpperCase() ?? ""}`}
              soloLectura={!puedeEditar}
              onReload={() => cargarNotas(true)}
              onOrientadorGuardado={actualizarOrientador}
            />
          )}
        </Box>
      </Dialog>

      <OptionsModal
        open={openModal}
        onClose={() => setOpenModal(false)}
        title="Buscar estudiante para registrar"
        content={
          <DisponiblesAgregar
            endPoint="http://localhost:1234/estudiantes"
            id_componente={id_grado}
            onSuccess={() => {
              setShowRetirar(null);
              setOpenModal(false);
              cargar();
              setShowAlert("agregar");
            }}
            mode="grados"
            filterCondition={(estudiante) => estudiante.año === "Sin Asignar"}
            displayText={(estudiante) =>
              `${estudiante.nombre} ${estudiante.apellido}`
            }
          />
        }
      />
      <OptionsModal
        open={confirmarCambioGrado !== null}
        onClose={() => setConfirmarCambioGrado(null)}
        title="Confirmar cambio de grado"
        content={
          <div style={{ padding: 10, textAlign: "center" }}>
            <p>
              ¿Estás seguro de mover el estudiante al grado{" "}
              <strong>{confirmarCambioGrado?.gradoTexto}</strong>?
            </p>
            <br />
            <p>Esta acción puede afectar sus notas y su historial académico.</p>
          </div>
        }
        optionalBtn={
          <div
            style={{ display: "flex", gap: "10px", justifyContent: "center" }}
          >
            <Button
              variant="secondary"
              onClick={() => setConfirmarCambioGrado(null)}
            >
              Cancelar
            </Button>
            <Button
              variant="success"
              onClick={() => {
                const data = confirmarCambioGrado;
                if (!data) return;
                if (data.mismoAnio) {
                  // Abrir modal para preguntar por notas
                  setConfirmarNotasModal({
                    id_estudiante: data.id_estudiante,
                    id_grado_nuevo: data.id_grado_nuevo,
                    id_relacion: data.id_relacion,
                  });
                } else {
                  // Cambio de año: ejecutar sin preservar notas
                  ejecutarCambioDeGrado(
                    data.id_estudiante,
                    data.id_grado_nuevo,
                    data.id_relacion,
                    false,
                  );
                }
                setConfirmarCambioGrado(null);
              }}
            >
              Confirmar
            </Button>
          </div>
        }
      />
      {/* NUEVO MODAL: CONFIRMAR PRESERVAR NOTAS */}
      <OptionsModal
        open={confirmarNotasModal !== null}
        onClose={() => setConfirmarNotasModal(null)}
        title="Conservar Notas"
        content={
          <div style={{ padding: 10, textAlign: "center" }}>
            <p>
              Estás moviendo al estudiante a una sección del{" "}
              <strong>mismo año</strong>.
            </p>
            <br />
            <p>
              ¿Deseas conservar las notas del estudiante en las asignaturas
              compatibles?
            </p>
          </div>
        }
        optionalBtn={
          <div
            style={{ display: "flex", gap: "10px", justifyContent: "center" }}
          >
            <Button
              variant="danger"
              disabled={loadingCambioGrado}
              onClick={() => {
                if (confirmarNotasModal) {
                  ejecutarCambioDeGrado(
                    confirmarNotasModal.id_estudiante,
                    confirmarNotasModal.id_grado_nuevo,
                    confirmarNotasModal.id_relacion,
                    false, // NO preservar notas
                  );
                }
              }}
            >
              No, resetear notas
            </Button>

            <Button
              variant="success"
              disabled={loadingCambioGrado}
              onClick={() => {
                if (confirmarNotasModal) {
                  ejecutarCambioDeGrado(
                    confirmarNotasModal.id_estudiante,
                    confirmarNotasModal.id_grado_nuevo,
                    confirmarNotasModal.id_relacion,
                    true, // SÍ preservar notas
                  );
                }
              }}
            >
              Sí, conservar notas
            </Button>
          </div>
        }
      />
      {showAlert && (
        <AlertDemo
          duration={2000}
          onClose={() => setShowAlert("")}
          action={showAlert}
        />
      )}
    </>
  );
}
