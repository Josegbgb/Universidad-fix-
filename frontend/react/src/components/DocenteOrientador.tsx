import { useState } from "react";
import { Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from "@mui/material";
import { guardarOrientador, type DocenteOrientador } from "@/api/ProfesoresPonerNotas";
import { obtenerProfesores } from "@/api/profesores";
import type { Profesores } from "@/interfaces/interface";

// El mismo editor se usa en el encabezado de Grados y en la sábana.
export function DocenteOrientadorControl({ idGrado, idPeriodo, orientador, soloLectura, onGuardado }: {
  idGrado: number;
  idPeriodo: number;
  orientador: DocenteOrientador | null;
  soloLectura: boolean;
  onGuardado: (orientador: DocenteOrientador) => void;
}) {
  const [opciones, setOpciones] = useState<DocenteOrientador[] | null>(null);
  const [seleccion, setSeleccion] = useState<DocenteOrientador | null>(null);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function abrirEditor() {
    setCargando(true);
    setError("");
    try {
      const docentes: Profesores[] = await obtenerProfesores();
      if (!Array.isArray(docentes)) throw new Error("No se pudo consultar la lista de docentes.");
      const disponibles = docentes.map((docente) => ({ id: docente.id, nombre: [docente.nombre, docente.apellido].join(" ") }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
      setSeleccion(disponibles.find((docente) => docente.id === orientador?.id) ?? null);
      setOpciones(disponibles);
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo consultar la lista de docentes.");
    } finally {
      setCargando(false);
    }
  }

  async function guardar() {
    if (!seleccion || guardando) return;
    setGuardando(true);
    setError("");
    try {
      onGuardado(await guardarOrientador(idGrado, idPeriodo, seleccion.id));
      setOpciones(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo guardar el docente orientador.");
    } finally {
      setGuardando(false);
    }
  }

  function cerrar() {
    if (guardando) return;
    setOpciones(null);
    setError("");
  }

  return (
    <Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
        <Typography component="span" variant="body2">
          <strong>Docente orientador</strong> · {orientador?.nombre ?? "Sin asignar"}
        </Typography>
        {!soloLectura && <Button size="small" disabled={cargando} onClick={() => void abrirEditor()}>
          {cargando ? "Consultando docentes…" : orientador ? "Cambiar orientador" : "Asignar orientador"}
        </Button>}
      </Box>
      {error && !opciones && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
      <Dialog open={opciones !== null && !soloLectura} onClose={cerrar} fullWidth maxWidth="xs">
        <DialogTitle>Docente orientador</DialogTitle>
        <DialogContent>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Autocomplete options={opciones ?? []} value={seleccion} disabled={guardando}
            onChange={(_, docente) => setSeleccion(docente)} getOptionLabel={(docente) => docente.nombre}
            isOptionEqualToValue={(a, b) => a.id === b.id} noOptionsText="No hay docentes disponibles"
            renderInput={(params) => <TextField {...params} label="Buscar docente" sx={{ mt: 1 }} />} />
        </DialogContent>
        <DialogActions>
          <Button onClick={cerrar} disabled={guardando}>Cancelar</Button>
          <Button variant="contained" onClick={() => void guardar()} disabled={guardando || !seleccion}>Guardar</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
