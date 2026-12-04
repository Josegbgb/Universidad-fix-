import { useEffect, useState } from "react";
import {
  Alert, Box, Button, Card, CardContent, CircularProgress, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TablePagination, TableRow, TableSortLabel,
  TextField, Tooltip, Typography,
} from "@mui/material";
import { obtenerRendimiento, type FichaRendimiento, type NotaRendimiento, type Rendimiento } from "@/api/estadisticas";
import { GraficoColumnas, usePaletaEstadisticas } from "./GraficosEstadisticas";
import { puntaje } from "@calificaciones";

type DatosSeccion = Extract<Rendimiento, { vista: "seccion" }>;
type Grupo = Rendimiento["grupos"][number];
const numero = new Intl.NumberFormat("es-VE", { maximumFractionDigits: 0 });
const ordenarTexto = new Intl.Collator("es", { sensitivity: "base", numeric: true });
const tamanoPagina = 15;

function mostrarNota(nota: NotaRendimiento) {
  if (nota === null) return "Sin nota";
  return typeof nota === "number" ? numero.format(nota) : nota;
}

function compararNotas(a: number | null, b: number | null, direccion: "asc" | "desc") {
  // Una nota ausente o IN queda después de las calificaciones en ambos sentidos.
  if (a === null) return b === null ? 0 : 1;
  if (b === null) return -1;
  return direccion === "asc" ? a - b : b - a;
}

function TablaEstudiantes({ datos }: { datos: DatosSeccion }) {
  const [columna, setColumna] = useState<number | "promedio">("promedio");
  const [direccion, setDireccion] = useState<"asc" | "desc">("desc");
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(0);
  const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const palabras = normalizar(busqueda).trim().split(/\s+/).filter(Boolean);
  const alumnos = datos.alumnos.filter((e) => {
    const texto = normalizar(`${e.nombre} ${e.apellido} ${e.cedula} ${e.id}`);
    return palabras.every((palabra) => texto.includes(palabra));
  }).sort((a, b) => {
    const notaA = columna === "promedio" ? a.promedio : a.notas[columna]?.definitiva;
    const notaB = columna === "promedio" ? b.promedio : b.notas[columna]?.definitiva;
    const orden = (nota: NotaRendimiento | undefined) => nota === undefined || nota === null || nota === "IN" || nota === "NC" ? null : puntaje(nota);
    return compararNotas(orden(notaA), orden(notaB), direccion)
      || ordenarTexto.compare(a.apellido, b.apellido) || ordenarTexto.compare(a.nombre, b.nombre) || a.id - b.id;
  });
  const paginaVisible = Math.min(pagina, Math.max(0, Math.ceil(alumnos.length / tamanoPagina) - 1));

  function cambiarOrden(clave: typeof columna) {
    setDireccion(columna === clave && direccion === "desc" ? "asc" : "desc");
    setColumna(clave);
    setPagina(0);
  }

  return (
    <Card variant="outlined">
      <CardContent>
        <Stack spacing={1.5}>
          <Typography variant="h6" component="h3" fontWeight={700}>Calificaciones por estudiante</Typography>
          <Typography color="text.secondary">
            Pasa el cursor sobre una definitiva, enfócala con el teclado o mantenla pulsada para ver los tres lapsos.
          </Typography>
          <TextField size="small" label="Buscar por nombre, apellido, cédula o ID" value={busqueda}
            sx={{ width: "100%", maxWidth: 410 }} onChange={(e) => { setBusqueda(e.target.value); setPagina(0); }} />
          <TableContainer role="region" aria-label="Calificaciones por estudiante" tabIndex={0}
            sx={{ maxHeight: 570, border: 1, borderColor: "divider", borderRadius: 1 }}>
            <Table size="small" stickyHeader aria-label="Definitivas por estudiante y materia"
              sx={{ tableLayout: "auto" }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ minWidth: 120 }}>Nombre</TableCell>
                  <TableCell sx={{ minWidth: 120 }}>Apellido</TableCell>
                  <TableCell>Cédula</TableCell>
                  <TableCell>ID</TableCell>
                  <TableCell>Sección</TableCell>
                  <TableCell align="right" sortDirection={columna === "promedio" ? direccion : false}>
                    <TableSortLabel active={columna === "promedio"} direction={columna === "promedio" ? direccion : "desc"}
                      onClick={() => cambiarOrden("promedio")}>Promedio</TableSortLabel>
                  </TableCell>
                  {datos.asignaturas.map((a) => (
                    <TableCell key={a.id} align="right" sx={{ minWidth: 140 }} sortDirection={columna === a.id ? direccion : false}>
                      <TableSortLabel active={columna === a.id} direction={columna === a.id ? direccion : "desc"}
                        onClick={() => cambiarOrden(a.id)}>{a.nombre}</TableSortLabel>
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {alumnos.slice(paginaVisible * tamanoPagina, (paginaVisible + 1) * tamanoPagina).map((e) => (
                  <TableRow key={e.id} hover>
                    <TableCell>{e.nombre}</TableCell>
                    <TableCell>{e.apellido}</TableCell>
                    <TableCell>{e.cedula}</TableCell>
                    <TableCell>{e.id}</TableCell>
                    <TableCell>{e.seccion}</TableCell>
                    <TableCell align="right">
                      <Typography variant="body2" fontWeight={700}>{mostrarNota(e.promedio)}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
                        {e.materiasConPromedio} de {e.totalMaterias} materias
                      </Typography>
                    </TableCell>
                    {datos.asignaturas.map((a) => {
                      const nota = e.notas[a.id];
                      return (
                        <TableCell key={a.id} align="right">
                          {nota ? (
                            <Tooltip describeChild arrow title={
                              <Stack spacing={0.25} sx={{ p: 0.25, fontSize: "0.875rem" }}>
                                {nota.lapsos.map((lapso, i) => <span key={i}>Lapso {i + 1}: {mostrarNota(lapso)}</span>)}
                              </Stack>
                            }>
                              <Box component="span" tabIndex={0} sx={{ whiteSpace: "nowrap", cursor: "help", borderBottom: "1px dotted" }}>
                                {mostrarNota(nota.definitiva)}
                              </Box>
                            </Tooltip>
                          ) : <Typography variant="body2" color="text.secondary">No cursada</Typography>}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
                {!alumnos.length && (
                  <TableRow><TableCell colSpan={6 + datos.asignaturas.length}>
                    {busqueda ? "Ningún estudiante coincide con la búsqueda." : "No hay estudiantes en esta sección."}
                  </TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
          {alumnos.length > tamanoPagina && (
            <TablePagination component="div" count={alumnos.length} page={paginaVisible} rowsPerPage={tamanoPagina}
              rowsPerPageOptions={[tamanoPagina]} onPageChange={(_, siguiente) => setPagina(siguiente)}
              labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count} estudiantes`}
              getItemAriaLabel={(tipo) => tipo === "next" ? "Página siguiente" : "Página anterior"} />
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

function TablaSecciones({ grupos, abrirSeccion }: {
  grupos: Grupo[];
  abrirSeccion: (anio: number, seccion: string) => void;
}) {
  const [direccion, setDireccion] = useState<"desc" | "asc">("desc");
  const ordenados = [...grupos].sort((a, b) => a.anio - b.anio
    || compararNotas(a.promedio, b.promedio, direccion) || ordenarTexto.compare(a.seccion, b.seccion));

  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="h6" component="h3" fontWeight={700}>Promedios de secciones por año</Typography>
        <Typography color="text.secondary" sx={{ mb: 1.5 }}>
          Cada estudiante con promedio aporta el mismo peso. La carga de lapsos incluye las IN registradas.
        </Typography>
        <TableContainer role="region" aria-label="Promedios de secciones" tabIndex={0} sx={{ maxHeight: 420 }}>
          <Table size="small" stickyHeader aria-label="Promedios de secciones por año">
            <TableHead><TableRow>
              <TableCell>Año</TableCell>
              <TableCell>Sección</TableCell>
              <TableCell align="right" sortDirection={direccion}>
                <TableSortLabel active direction={direccion} onClick={() => setDireccion(direccion === "asc" ? "desc" : "asc")}>
                  Promedio
                </TableSortLabel>
              </TableCell>
              <TableCell align="right">Estudiantes con promedio</TableCell>
              <TableCell align="right">Lapsos registrados</TableCell>
              <TableCell />
            </TableRow></TableHead>
            <TableBody>
              {ordenados.map((g, i) => (
                <TableRow key={`${g.anio}-${g.seccion}`} hover sx={{
                  "& > td": i > 0 && ordenados[i - 1].anio !== g.anio ? { borderTop: 2, borderColor: "divider" } : {},
                }}>
                  <TableCell>{g.anio}°</TableCell>
                  <TableCell>{g.seccion}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{mostrarNota(g.promedio)}</TableCell>
                  <TableCell align="right">{g.conPromedio} de {g.matriculados}</TableCell>
                  <TableCell align="right">{g.lapsosEsperados ? `${g.lapsosRegistrados} de ${g.lapsosEsperados}` : "Sin materias"}</TableCell>
                  <TableCell align="right">
                    <Button size="small" onClick={() => abrirSeccion(g.anio, g.seccion)}
                      aria-label={`Ver estudiantes de ${g.anio}° ${g.seccion}`} sx={{ whiteSpace: "nowrap" }}>
                      Ver estudiantes
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </CardContent>
    </Card>
  );
}

function TablaPromedios({ titulo, alumnos, direccion, mensaje }: {
  titulo: string; alumnos: FichaRendimiento[]; direccion: "asc" | "desc"; mensaje: string;
}) {
  const ordenados = [...alumnos].sort((a, b) => a.anio - b.anio || compararNotas(a.promedio, b.promedio, direccion)
    || ordenarTexto.compare(a.seccion, b.seccion) || ordenarTexto.compare(a.apellido, b.apellido));

  return (
    <Card variant="outlined" sx={{ minWidth: 0 }}>
      <CardContent>
        <Typography variant="h6" component="h3" fontWeight={700} gutterBottom>{titulo}</Typography>
        {ordenados.length ? (
          <TableContainer role="region" aria-label={titulo} tabIndex={0} sx={{ maxHeight: 370 }}>
            <Table size="small" stickyHeader aria-label={titulo}>
              <TableHead><TableRow>
                <TableCell>Año y sección</TableCell>
                <TableCell>Estudiante</TableCell>
                <TableCell align="right">Promedio</TableCell>
                <TableCell align="right">Materias con promedio</TableCell>
              </TableRow></TableHead>
              <TableBody>
                {ordenados.map((e, i) => (
                  <TableRow key={e.id} hover sx={{
                    "& > td": i > 0 && ordenados[i - 1].anio !== e.anio ? { borderTop: 2, borderColor: "divider" } : {},
                  }}>
                    <TableCell>{e.anio}° {e.seccion}</TableCell>
                    <TableCell>{e.nombre} {e.apellido}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{mostrarNota(e.promedio)}</TableCell>
                    <TableCell align="right">{e.materiasConPromedio} de {e.totalMaterias}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        ) : <Typography color="text.secondary">{mensaje}</Typography>}
      </CardContent>
    </Card>
  );
}

export default function RendimientoAcademico({ periodo, grado, seccion, revision, abrirSeccion }: {
  periodo: string; grado: string; seccion: string; revision: number;
  abrirSeccion: (anio: number, seccion: string) => void;
}) {
  const paleta = usePaletaEstadisticas();
  const clave = JSON.stringify([periodo, grado, seccion, revision]);
  const [respuesta, setRespuesta] = useState<{ clave: string; datos?: Rendimiento }>();

  // Cancela la consulta anterior para que un cambio rápido de filtros no mezcle secciones.
  useEffect(() => {
    const controller = new AbortController();
    obtenerRendimiento(periodo, grado, seccion, controller.signal).then((datos) => {
      if (!controller.signal.aborted) setRespuesta({ clave, datos });
    }).catch(() => {
      if (!controller.signal.aborted) setRespuesta({ clave });
    });
    return () => controller.abort();
  }, [clave, periodo, grado, seccion]);

  if (respuesta?.clave !== clave) return <CircularProgress size={24} aria-label="Cargando rendimiento académico" />;
  if (!respuesta.datos) return <Alert severity="error">No se pudo cargar el rendimiento académico.</Alert>;
  const datos = respuesta.datos;
  if (!datos.grupos.length) return <Alert severity="info">No hay datos de rendimiento para esta selección.</Alert>;

  return (
    <Stack component="section" spacing={2}>
      <Box>
        <Typography variant="h5" component="h2" fontWeight={700}>Seguimiento académico</Typography>
        <Typography color="text.secondary">
          Los promedios usan los lapsos registrados. Una IN cuenta como cero cuando hay una nota numérica en la materia.
        </Typography>
      </Box>
      {datos.vista === "seccion" && <TablaEstudiantes key={`${periodo}-${grado}-${seccion}`} datos={datos} />}
      <GraficoColumnas titulo="Estudiantes con materias bajo 10 y reprobados al cierre"
        ayuda="Cada estudiante se cuenta una vez. El seguimiento incluye a quienes todavía no tienen un resultado final y tienen alguna materia por debajo de 10."
        filas={datos.grupos.map((g) => ({ nombre: `${g.anio}° ${g.seccion}`, riesgo: g.enRiesgo, reprobados: g.reprobados }))}
        series={[
          { clave: "riesgo", nombre: "En seguimiento", color: paleta.warning.main },
          { clave: "reprobados", nombre: "Reprobados al cierre", color: paleta.error.main },
        ]} />
      {datos.vista === "resumen" && (
        <>
          <TablaSecciones grupos={datos.grupos} abrirSeccion={abrirSeccion} />
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
            <TablaPromedios titulo="Promedios destacados · 18 o más" alumnos={datos.destacados} direccion="desc"
              mensaje="No hay estudiantes con promedio de 18 o más para esta selección." />
            <TablaPromedios titulo="Promedios bajos · Menos de 12" alumnos={datos.bajos} direccion="asc"
              mensaje="No hay estudiantes con promedio menor de 12 para esta selección." />
          </Box>
        </>
      )}
    </Stack>
  );
}
