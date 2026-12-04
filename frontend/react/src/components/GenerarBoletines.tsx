import { useState } from "react";
import {
  Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  Radio, RadioGroup, Stack, TextField, Typography, createFilterOptions,
} from "@mui/material";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import { formatearDocumento } from "@documentos";
import { obtenerBoletines } from "@/api/boletines";
import type { Estudiantes } from "@/interfaces/interface";

type Estudiante = Pick<Estudiantes, "id_estudiante" | "nombre" | "apellido" | "cedula">;
const nombre = (estudiante: Estudiante) => [estudiante.apellido, estudiante.nombre].join(" ");
const buscarEstudiante = createFilterOptions<Estudiante>({
  stringify: (estudiante) => [nombre(estudiante), estudiante.nombre + " " + estudiante.apellido,
    formatearDocumento(estudiante.cedula), estudiante.cedula].join(" "),
});

export default function GenerarBoletines({ idGrado, idPeriodo, estudiantes, orientadorAsignado }: {
  idGrado: number;
  idPeriodo: number;
  estudiantes: Estudiante[];
  orientadorAsignado: boolean | undefined;
}) {
  const [abierto, setAbierto] = useState(false);
  const [modo, setModo] = useState<"todos" | "individual">("todos");
  const [seleccion, setSeleccion] = useState<Estudiante | null>(null);
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState("");

  function abrir() {
    setModo("todos");
    setSeleccion(null);
    setError("");
    setAbierto(true);
  }

  async function descargar() {
    if (generando || (modo === "individual" && !seleccion)) return;
    setGenerando(true);
    setError("");
    try {
      // La lista en pantalla ayuda a seleccionar. El PDF se genera con los datos vigentes del servidor.
      const [datos, { descargarBoletinesPDF }] = await Promise.all([
        obtenerBoletines(idGrado, idPeriodo, modo === "individual" ? seleccion?.id_estudiante : undefined),
        import("@/utils/boletinesPDF"),
      ]);
      await descargarBoletinesPDF(datos, modo === "individual");
      setAbierto(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudieron generar los boletines.");
    } finally {
      setGenerando(false);
    }
  }

  return (
    <>
      <Button size="small" variant="outlined" startIcon={<PictureAsPdfIcon />} onClick={abrir}>
        Generar boletines
      </Button>
      <Dialog open={abierto} onClose={() => { if (!generando) setAbierto(false); }}
        aria-labelledby="titulo-generar-boletines" fullWidth maxWidth="xs">
        <DialogTitle id="titulo-generar-boletines">Generar boletines</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <RadioGroup aria-label="Estudiantes incluidos en el PDF" value={modo}
              onChange={(e) => setModo(e.target.value === "individual" ? "individual" : "todos")}>
              <FormControlLabel value="todos" control={<Radio />} label="Todos los estudiantes de la sección" disabled={generando} />
              <FormControlLabel value="individual" control={<Radio />} label="Un estudiante" disabled={generando} />
            </RadioGroup>
            {modo === "individual" && (
              <Autocomplete options={estudiantes} value={seleccion} disabled={generando} filterOptions={buscarEstudiante}
                isOptionEqualToValue={(a, b) => a.id_estudiante === b.id_estudiante}
                getOptionKey={(estudiante) => estudiante.id_estudiante}
                getOptionLabel={(estudiante) => nombre(estudiante) + " · " + formatearDocumento(estudiante.cedula)}
                noOptionsText="No hay estudiantes que coincidan" onChange={(_, estudiante) => setSeleccion(estudiante)}
                renderInput={(params) => <TextField {...params} label="Buscar por nombre, apellido o documento" />} />
            )}
            <Typography variant="body2" color="text.secondary">
              {modo === "todos"
                ? "PDF en carta vertical, ordenado por documento y con dos boletines por hoja."
                : "PDF en carta vertical. Se utiliza la mitad superior de la hoja."}
            </Typography>
            {!estudiantes.length && <Alert severity="info">Esta sección no tiene estudiantes matriculados.</Alert>}
            {orientadorAsignado === false && <Alert severity="warning">El espacio del docente orientador quedará en blanco hasta que se le asigne.</Alert>}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAbierto(false)} disabled={generando}>Cancelar</Button>
          <Button variant="contained" onClick={() => void descargar()}
            disabled={generando || !estudiantes.length || (modo === "individual" && !seleccion)}>
            {generando ? "Generando PDF…" : "Descargar PDF"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
