import { guardarNota, type DocenteOrientador, type NotaSabana, type SabanaGrado } from "@/api/ProfesoresPonerNotas";
import { DocenteOrientadorControl } from "./DocenteOrientador";
import {
  Box,
  IconButton,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { Save } from "@mui/icons-material";
import * as ScrollArea from "@radix-ui/react-scroll-area";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import jsPDF from "jspdf";
import autoTable, { type CellInput, type Styles } from "jspdf-autotable";
import { AlertDemo } from "./Alert";
import logo from "../../public/LOGO_LICEO.png";
import { definitiva, esOrientacion, leerNota, literalDeNota, notaLapso, puntaje } from "@calificaciones";
import { formatearDocumento } from "@documentos";
import { cargarEscudoLiceo } from "@/utils/escudoLiceo";

type Estudiante = SabanaGrado["estudiantes"][number];
type Notas = Estudiante["notas"][number];
type Conteo = { aprobados: number; aplazados: number; inasistentes: number; noCursan: number; suma: number };

const FILAS_POR_SABANA = 45;
const LAPSOS = [1, 2, 3];
const ENCABEZADOS_ESTUDIANTE = ["N.º", "Documento", "Apellidos y nombres"];
const ENCABEZADOS_NOTAS = ["1.º", "2.º", "3.º", "Def."];
const ANCHOS_ESTUDIANTE = [48, 156, 145, 145];
const ANCHO_NOTA = 76;
const CANTIDAD_COLUMNAS_IDENTIDAD = ANCHOS_ESTUDIANTE.length;
const ANCHO_BARRA = 14;
const separador = { borderRight: 1, borderColor: "divider" };
const formatoPromedio = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NOMBRE_INSTITUCION = [
  "REPÚBLICA BOLIVARIANA DE VENEZUELA",
  "MINISTERIO DEL PODER POPULAR PARA LA EDUCACIÓN",
  'LICEO "GRAN MARISCAL ANTONIO JOSÉ DE SUCRE"',
];
const fechaSabana = () => new Date().toLocaleDateString("es-VE", { timeZone: "America/Caracas" });

function notasPorColumna(notas: Notas | undefined) {
  const lapsos = LAPSOS.map((lapso) => notaLapso(notas?.[lapso] ?? null));
  return [...lapsos, definitiva(lapsos, false)];
}

function notaNumerica(nota: NotaSabana) {
  return nota === "IN" || nota === "NC" || nota === null ? nota : puntaje(nota);
}

function mostrarNota(nota: NotaSabana, promedio = false) {
  if (nota === null) return "";
  if (typeof nota !== "number") return nota;
  return promedio ? formatoPromedio.format(nota) : String(nota).padStart(2, "0");
}

// Los totales abarcan toda la sección. Cada lapso y la definitiva tienen su propio conteo.
function contarResultados(filas: NotaSabana[][]) {
  const conteos: Conteo[] = ENCABEZADOS_NOTAS.map(() => ({ aprobados: 0, aplazados: 0, inasistentes: 0, noCursan: 0, suma: 0 }));
  for (const notas of filas) {
    notas.forEach((nota, columna) => {
      if (nota === null) return;
      const conteo = conteos[columna];
      if (nota === "NC") conteo.noCursan++;
      else if (nota === "IN") conteo.inasistentes++;
      else {
        const numero = typeof nota === "number" ? nota : puntaje(nota);
        conteo[numero >= 10 ? "aprobados" : "aplazados"]++;
        conteo.suma += numero;
      }
    });
  }
  return conteos;
}

function calcularResumen({ asignaturas, estudiantes }: SabanaGrado) {
  const areas = asignaturas.map((asignatura) => ({
    ...asignatura,
    literal: esOrientacion(asignatura.nombre),
    conteos: contarResultados(estudiantes.map((estudiante) => notasParaResumen(estudiante, asignatura.id_rel_grado_asignatura))),
  }));
  const numericas = areas.filter((area) => !area.literal);
  const promedios = estudiantes.map((estudiante) => {
    const notas = numericas.map((area) => notasParaResumen(estudiante, area.id_rel_grado_asignatura));
    return ENCABEZADOS_NOTAS.map((_, columna) => {
      const valores = notas.map((fila) => fila[columna]);
      const numeros = valores.filter((nota): nota is number => typeof nota === "number");
      if (numeros.length) return numeros.reduce((suma, nota) => suma + nota, 0) / numeros.length;
      return valores.includes("IN") ? "IN" : null;
    });
  });
  return { areas, promedios, resumenPromedio: contarResultados(promedios) };
}

function notasParaResumen(estudiante: Estudiante, materia: number) {
  const notas = notasPorColumna(estudiante.notas[materia]);
  // Una matrícula retirada conserva lo registrado antes del retiro, fuera del resto de los conteos.
  return notas.map((nota, indice) => estudiante.lapsoRetiro && indice + 1 >= estudiante.lapsoRetiro ? null : nota);
}

const criterios: { etiqueta: string; mostrar: (conteo: Conteo, retiros: number) => string }[] = [
  { etiqueta: "N.º estudiantes aprobados", mostrar: (c) => mostrarNota(c.aprobados) },
  { etiqueta: "N.º estudiantes aplazados", mostrar: (c) => mostrarNota(c.aplazados) },
  { etiqueta: "% estudiantes aprobados", mostrar: (c) => porcentaje(c.aprobados, c) },
  { etiqueta: "% estudiantes aplazados", mostrar: (c) => porcentaje(c.aplazados, c) },
  { etiqueta: "Total N.º estudiantes asistentes", mostrar: (c) => mostrarNota(c.aprobados + c.aplazados) },
  { etiqueta: "N.º estudiantes inasistentes en el lapso", mostrar: (c) => mostrarNota(c.inasistentes) },
  { etiqueta: "N.º estudiantes retirados en el lapso", mostrar: (_, r) => mostrarNota(r) },
  { etiqueta: "N.º estudiantes que no cursan la materia", mostrar: (c) => mostrarNota(c.noCursan) },
  { etiqueta: "Promedio de la sección", mostrar: (c) => c.aprobados + c.aplazados ? mostrarNota(c.suma / (c.aprobados + c.aplazados), true) : "—" },
];

function porcentaje(valor: number, conteo: Conteo) {
  const evaluados = conteo.aprobados + conteo.aplazados;
  return evaluados ? mostrarNota(Math.round(100 * valor / evaluados)) : "—";
}

const columnasArea = (area: { literal: boolean }) => area.literal ? 8 : 4;

function dibujarEncabezadoPDF(doc: jsPDF, logoBase64: string, grado: string, periodo: string, orientador: string) {
  const ancho = doc.internal.pageSize.getWidth();
  if (logoBase64) {
    const logo = doc.getImageProperties(logoBase64);
    const escala = 15 / Math.max(logo.width, logo.height);
    const alto = logo.height * escala;
    doc.addImage(logoBase64, "PNG", 13, 12 - alto / 2, logo.width * escala, alto);
  }
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(NOMBRE_INSTITUCION, ancho * 0.30, 7.5, { align: "center", lineHeightFactor: 1.25 });
  const derecha = ancho * 0.57;
  const etiqueta = 40;
  const valor = 83;
  doc.setFont("helvetica", "normal");
  doc.setDrawColor(0);
  doc.setLineWidth(0.15);
  doc.rect(derecha, 5, etiqueta + valor, 10);
  doc.line(derecha, 10, derecha + etiqueta + valor, 10);
  doc.line(derecha + etiqueta, 5, derecha + etiqueta, 15);
  doc.line(derecha + etiqueta + 33, 10, derecha + etiqueta + 33, 15);
  doc.text("DOCENTE ORIENTADOR", derecha + 2, 8.4);
  doc.text(orientador, derecha + etiqueta + valor / 2, 8.4, { align: "center", maxWidth: valor - 4 });
  doc.text("AÑO / SECCIÓN", derecha + 2, 13.4);
  doc.text(grado, derecha + etiqueta + 16.5, 13.4, { align: "center" });
  doc.text(periodo, derecha + etiqueta + 58, 13.4, { align: "center" });
  doc.rect(derecha, 15, etiqueta + 33, 5);
  doc.text(`Fecha: ${fechaSabana()}`, derecha + 2, 18.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("SÁBANA GENERAL DE NOTAS", ancho / 2, 25, { align: "center" });
}

function exportarSabanaPDF(
  estudiantes: Estudiante[],
  { areas, promedios, resumenPromedio }: ReturnType<typeof calcularResumen>,
  paginas: number,
  logoBase64: string,
  grado: string,
  data: SabanaGrado,
) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "legal" });
  const areasPorPagina = 10;
  const bloques = Math.max(1, Math.ceil(areas.length / areasPorPagina));
  const anchoTabla = doc.internal.pageSize.getWidth() - 12;
  const anchosFijos = [6, 25, 30, 30];

  for (let pagina = 0; pagina < paginas; pagina++) {
    for (let bloque = 0; bloque < bloques; bloque++) {
      if (pagina || bloque) doc.addPage();
      const grupos = areas.slice(bloque * areasPorPagina, (bloque + 1) * areasPorPagina);
      const mostrarPromedio = bloque === bloques - 1;
      const columnasNotas = grupos.reduce((total, a) => total + columnasArea(a), mostrarPromedio ? 4 : 0);
      const anchoNotas = (anchoTabla - anchosFijos.reduce((suma, ancho) => suma + ancho, 0)) / columnasNotas;
      const anchos = [...anchosFijos, ...Array<number>(columnasNotas).fill(anchoNotas)];
      const columnStyles: Record<number, Partial<Styles>> = Object.fromEntries(anchos.map((ancho, i) => [
        i, { cellWidth: ancho, halign: i === 2 || i === 3 ? "left" : "center" },
      ]));

      const hayLiterales = grupos.some((area) => area.literal);
      const filasCabecera = hayLiterales ? 3 : 2;
      const head: CellInput[][] = [
        [
          ...ENCABEZADOS_ESTUDIANTE.map((content, i) => ({ content: content.toUpperCase(), rowSpan: filasCabecera, colSpan: i === 2 ? 2 : 1 })),
          ...grupos.map((area) => ({ content: area.nombre.toUpperCase(), colSpan: columnasArea(area) })),
          ...(mostrarPromedio ? [{ content: "PROMEDIOS", colSpan: 4 }] : []),
        ],
        [
          ...grupos.flatMap((area) => ENCABEZADOS_NOTAS.map((content) => ({
            content, colSpan: area.literal ? 2 : 1, rowSpan: hayLiterales && !area.literal ? 2 : 1,
          }))),
          ...(mostrarPromedio ? ENCABEZADOS_NOTAS.map((content) => ({ content, rowSpan: hayLiterales ? 2 : 1 })) : []),
        ],
      ];
      if (hayLiterales) head.push(grupos.filter((a) => a.literal).flatMap(() => ["N", "L", "N", "L", "N", "L", "N", "L"]));

      // Las posiciones vacías conservan su número y el espacio reservado hasta completar 45 filas.
      const body = Array.from({ length: FILAS_POR_SABANA }, (_, fila) => {
        const indice = pagina * FILAS_POR_SABANA + fila;
        const estudiante = estudiantes[indice];
        return [
          indice + 1,
          formatearDocumento(estudiante?.cedula),
          estudiante?.apellido ?? "",
          estudiante?.nombre ?? "",
          ...grupos.flatMap((area) => {
            const notas = notasPorColumna(estudiante?.notas[area.id_rel_grado_asignatura]);
            return notas.flatMap((nota) => area.literal
              ? [mostrarNota(notaNumerica(nota)), mostrarNota(literalDeNota(nota))]
              : [mostrarNota(nota)]);
          }),
          ...(mostrarPromedio ? ENCABEZADOS_NOTAS.map((_, i) => mostrarNota(promedios[indice]?.[i] ?? null, true)) : []),
        ];
      });

      const foot: CellInput[][] = [
        [
          { content: "DOCENTE POR ÁREA DE APRENDIZAJE", colSpan: CANTIDAD_COLUMNAS_IDENTIDAD },
          ...grupos.map((area) => ({ content: area.docentes.join(" / "), colSpan: columnasArea(area) })),
          ...(mostrarPromedio ? [{ content: "PROMEDIOS", colSpan: 4, rowSpan: 2 }] : []),
        ],
        [
          { content: "CRITERIOS / ÁREA DE APRENDIZAJE", colSpan: CANTIDAD_COLUMNAS_IDENTIDAD },
          ...grupos.map((area) => ({ content: area.nombre.toUpperCase(), colSpan: columnasArea(area) })),
        ],
        ...criterios.map((criterio) => [
          { content: criterio.etiqueta.toUpperCase(), colSpan: CANTIDAD_COLUMNAS_IDENTIDAD },
          ...grupos.flatMap((area) => area.conteos.map((conteo, i) => ({
            content: criterio.mostrar(conteo, data.retirosPorLapso[i + 1] ?? 0),
            colSpan: area.literal ? 2 : 1,
          }))),
          ...(mostrarPromedio ? resumenPromedio.map((conteo, i) => criterio.mostrar(conteo, data.retirosPorLapso[i + 1] ?? 0)) : []),
        ]),
      ];

      autoTable(doc, {
        head,
        body,
        foot,
        showFoot: "lastPage",
        startY: 28,
        margin: { top: 28, right: 6, bottom: 5, left: 6 },
        theme: "grid",
        rowPageBreak: "avoid",
        columnStyles,
        // La altura deja espacio para las 45 filas y el resumen en una hoja Legal horizontal.
        styles: {
          fontSize: 5.4,
          cellPadding: { top: 0.13, bottom: 0.13, left: 0.28, right: 0.28 },
          minCellHeight: 2.55,
          valign: "middle",
          textColor: 0,
          lineColor: 20,
          lineWidth: 0.12,
        },
        headStyles: { fillColor: 255, textColor: 0, fontStyle: "bold", halign: "center" },
        footStyles: { fillColor: 255, textColor: 0, fontStyle: "normal", halign: "center" },
        willDrawPage: () => dibujarEncabezadoPDF(doc, logoBase64, grado, data.periodo, data.orientador?.nombre ?? ""),
        didParseCell: ({ section, row, column, cell }) => {
          if (section === "foot" && column.index === 0) cell.styles.halign = "left";
          // Se ajustan los nombres largos para mantener la altura de cada fila impresa.
          const estudiante = section === "body" && column.index >= 1 && column.index <= 3;
          const docente = section === "foot" && row.index === 0 && column.index > 0 && cell.colSpan > 1;
          if ((!estudiante && !docente) || typeof cell.raw !== "string" || !cell.raw) return;
          const nombre = cell.raw.replace(/\s+/g, " ").trim();
          cell.text = [nombre];
          const ancho = anchos.slice(column.index, column.index + cell.colSpan).reduce((suma, valor) => suma + valor, -0.6);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(cell.styles.fontSize);
          if (estudiante) {
            const anchoNombre = doc.getTextWidth(nombre);
            if (anchoNombre > ancho) cell.styles.fontSize *= ancho / anchoNombre;
          } else {
            while (doc.splitTextToSize(nombre, ancho).length > 2) {
              cell.styles.fontSize *= 0.9;
              doc.setFontSize(cell.styles.fontSize);
            }
          }
        },
      });
    }
  }
  doc.save("sabana_notas.pdf");
}

export function TablaNotasAdmin({ data, grado, idGrado, idPeriodo, soloLectura, onReload, onOrientadorGuardado }: {
  data: SabanaGrado;
  grado: string;
  idGrado: number;
  idPeriodo: number;
  soloLectura: boolean;
  onReload: () => void;
  onOrientadorGuardado: (docente: DocenteOrientador) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [tempValue, setTempValue] = useState("");
  const [logoBase64, setLogoBase64] = useState("");
  const [pagina, setPagina] = useState(1);
  const [alert, setAlert] = useState<"actualizar" | "error" | null>(null);
  const viewport = useRef<HTMLDivElement>(null);

  const { asignaturas, estudiantes } = data;
  const resumen = useMemo(() => calcularResumen(data), [data]);
  const { areas, promedios, resumenPromedio } = resumen;
  const filasCabecera = areas.some((area) => area.literal) ? 3 : 2;
  const paginas = Math.max(1, Math.ceil(estudiantes.length / FILAS_POR_SABANA));
  const paginaActual = Math.min(pagina, paginas);
  const inicio = (paginaActual - 1) * FILAS_POR_SABANA;
  const matricula = estudiantes.slice(inicio, inicio + FILAS_POR_SABANA);

  const empezarEdicion = (estudiante: Estudiante, asignatura: typeof asignaturas[number], lapso: number) => {
    const idAsignatura = asignatura.id_rel_grado_asignatura;
    const nota = estudiante.notas[idAsignatura]?.[lapso] ?? null;
    if (nota === "NC" || estudiante.lapsoRetiro) return;
    setEditing([estudiante.id_estudiante, idAsignatura, lapso].join("-"));
    setTempValue(String(nota ?? ""));
  };

  // Enter baja al siguiente estudiante. Tab recorre los lapsos editables de la misma hoja.
  const irASiguiente = (fila: number, columna: number, lapso: number, direccion: "abajo" | "derecha") => {
    do {
      if (direccion === "abajo") {
        fila++;
      } else if (lapso < LAPSOS.length) {
        lapso++;
      } else {
        columna++;
        lapso = LAPSOS[0];
      }
      const estudiante = matricula[fila];
      const asignatura = asignaturas[columna];
      if (!estudiante || !asignatura) break;
      if (estudiante.lapsoRetiro || estudiante.notas[asignatura.id_rel_grado_asignatura]?.[lapso] === "NC") continue;
      empezarEdicion(estudiante, asignatura, lapso);
      return true;
    } while (true);
    setEditing(null);
    return false;
  };

  const handleSave = async (
    estudiante: Estudiante,
    fila: number,
    columna: number,
    lapso: number,
    direccion: "abajo" | "derecha",
  ) => {
    if (soloLectura || estudiante.lapsoRetiro) return;
    const valor = tempValue.trim();
    if (!valor) {
      // Una entrada vacía solo desplaza el foco y conserva la nota registrada.
      irASiguiente(fila, columna, lapso, direccion);
      return;
    }

    const nota = leerNota(valor, esOrientacion(asignaturas[columna].nombre), true);
    if (nota === null) {
      setAlert("error");
      return;
    }
    try {
      await guardarNota({
        id_rel_estudiante_grado: estudiante.id_rel_estudiante_grado,
        id_rel_grado_asignatura: asignaturas[columna].id_rel_grado_asignatura,
        id_lapso: lapso,
        nota,
      });
      if (!irASiguiente(fila, columna, lapso, direccion)) setAlert("actualizar");
      onReload();
    } catch {
      setAlert("error");
    }
  };

  useEffect(() => {
    let vigente = true;
    cargarEscudoLiceo(logo).then((escudo) => { if (vigente) setLogoBase64(escudo); })
      .catch(() => { /* La vista mantiene la imagen original si no se puede recortar. */ });
    return () => { vigente = false; };
  }, []);

  const barra = {
    display: "flex",
    p: "2px",
    touchAction: "none",
    userSelect: "none",
    bgcolor: "action.hover",
    "&:hover": { bgcolor: "action.selected" },
    "& [data-scroll-thumb]": { flex: 1, bgcolor: "text.secondary", borderRadius: 2 },
  };

  return (
    <>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 2, pb: 1 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <Box component="img" src={logoBase64 || logo} alt="Escudo del liceo" sx={{ width: 50, height: 50, objectFit: "contain" }} />
          <Box>
            {NOMBRE_INSTITUCION.map((texto) => <Typography key={texto} variant="body2" fontWeight={600}>{texto}</Typography>)}
          </Box>
        </Box>
        <Box sx={{ fontSize: "0.875rem" }}>
          <DocenteOrientadorControl idGrado={idGrado} idPeriodo={idPeriodo} orientador={data.orientador}
            soloLectura={soloLectura} onGuardado={onOrientadorGuardado} />
          <Box><strong>Año / sección</strong> {grado} · <strong>Año escolar</strong> {data.periodo} · <strong>Fecha</strong> {fechaSabana()}</Box>
        </Box>
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1, gap: 2 }}>
        <Typography component="h2" variant="subtitle1" fontWeight={700}>Sábana general de notas</Typography>
        <Box>
          {paginas > 1 && (
            <Pagination
              count={paginas}
              page={paginaActual}
              size="small"
              aria-label="Páginas de la sábana"
              getItemAriaLabel={(type, page) => {
                if (type === "page") return "Sábana " + page;
                return type === "previous" ? "Sábana anterior" : "Sábana siguiente";
              }}
              onChange={(_, value) => {
                setEditing(null);
                setPagina(value);
                viewport.current?.scrollTo({ top: 0 });
              }}
            />
          )}
        </Box>
        <Tooltip title="Exportar PDF">
          <IconButton aria-label="Exportar PDF" onClick={() => exportarSabanaPDF(estudiantes, resumen, paginas, logoBase64, grado, data)}>
            <Save />
          </IconButton>
        </Tooltip>
      </Box>

      {/* Las barras están ancladas al área visible. El cuerpo y el resumen se desplazan juntos. */}
      <Box
        component={ScrollArea.Root}
        type="always"
        sx={{ position: "relative", flex: 1, minHeight: 0, overflow: "hidden" }}
      >
        <Box
          component={ScrollArea.Viewport}
          ref={viewport}
          tabIndex={0}
          role="region"
          aria-label="Sábana de notas del grado"
          sx={{
            width: `calc(100% - ${ANCHO_BARRA}px)`,
            height: `calc(100% - ${ANCHO_BARRA}px)`,
            "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
          }}
        >
          <Table
            size="small"
            aria-label="Notas y resumen por área de aprendizaje"
            sx={{
              tableLayout: "fixed",
              minWidth: ANCHOS_ESTUDIANTE.reduce((total, ancho) => total + ancho, 0) + (areas.length + 1) * 4 * ANCHO_NOTA,
              "& th, & td": { px: 1, py: 0.5 },
              "& thead th, & tfoot th": { fontWeight: 600 },
            }}
          >
            <colgroup>
              {ANCHOS_ESTUDIANTE.map((ancho, i) => <col key={i} style={{ width: ancho }} />)}
              {areas.map((area) => (
                <col key={area.id_rel_grado_asignatura} span={columnasArea(area)} style={{ width: area.literal ? ANCHO_NOTA / 2 : ANCHO_NOTA }} />
              ))}
              <col span={4} style={{ width: ANCHO_NOTA }} />
            </colgroup>
            <TableHead>
              <TableRow>
                {ENCABEZADOS_ESTUDIANTE.map((titulo, columna) => (
                  <TableCell key={titulo} rowSpan={filasCabecera} colSpan={columna === 2 ? 2 : 1} align="center" sx={separador}>
                    {titulo}
                  </TableCell>
                ))}
                {areas.map((area) => (
                  <TableCell key={area.id_rel_grado_asignatura} align="center" colSpan={columnasArea(area)} sx={separador}>
                    {area.nombre}
                  </TableCell>
                ))}
                <TableCell align="center" colSpan={4}>Promedios</TableCell>
              </TableRow>
              <TableRow>
                {areas.flatMap((area) => ENCABEZADOS_NOTAS.map((titulo, columna) => (
                  <TableCell key={area.id_rel_grado_asignatura + "-" + titulo} align="center" colSpan={area.literal ? 2 : 1}
                    rowSpan={area.literal ? 1 : filasCabecera - 1} sx={columna === 3 ? separador : undefined}>
                    {titulo}
                  </TableCell>
                )))}
                {ENCABEZADOS_NOTAS.map((titulo) => <TableCell key={titulo} align="center" rowSpan={filasCabecera - 1}>{titulo}</TableCell>)}
              </TableRow>
              {filasCabecera === 3 && <TableRow>
                {areas.filter((area) => area.literal).flatMap((area) => ENCABEZADOS_NOTAS.flatMap((titulo) => [
                  <TableCell key={`${area.id_rel_grado_asignatura}-${titulo}-N`} align="center">N</TableCell>,
                  <TableCell key={`${area.id_rel_grado_asignatura}-${titulo}-L`} align="center">L</TableCell>,
                ]))}
              </TableRow>}
            </TableHead>
            <TableBody>
              {/* Las filas sin estudiante reservan espacio y quedan fuera del resumen. */}
              {Array.from({ length: FILAS_POR_SABANA }, (_, fila) => {
                const estudiante = matricula[fila];
                return (
                  <TableRow key={estudiante?.id_estudiante ?? "vacia-" + fila} sx={{ height: 36 }}>
                    <TableCell align="center" sx={separador}>{inicio + fila + 1}</TableCell>
                    <TableCell sx={{ ...separador, overflowWrap: "anywhere" }}>{formatearDocumento(estudiante?.cedula)}</TableCell>
                    <TableCell sx={separador}>{estudiante?.apellido}</TableCell>
                    <TableCell sx={separador} title={estudiante?.lapsoRetiro ? `Retirado en el lapso ${estudiante.lapsoRetiro}` : undefined}>{estudiante?.nombre}</TableCell>
                    {areas.map((asignatura, columna) => {
                      const idAsignatura = asignatura.id_rel_grado_asignatura;
                      const notas = notasPorColumna(estudiante?.notas[idAsignatura]);
                      const noCursa = notas[3] === "NC";
                      const estiloNC = noCursa ? {
                        bgcolor: (tema: import("@mui/material/styles").Theme) => tema.palette.mode === "dark" ? "rgba(0, 0, 0, 0.25)" : "action.hover",
                        color: "text.secondary",
                      } : {};
                      return (
                        <Fragment key={idAsignatura}>
                          {LAPSOS.map((lapso) => {
                            const key = [estudiante?.id_estudiante, idAsignatura, lapso].join("-");
                            const nota = notas[lapso - 1];
                            const valor = mostrarNota(asignatura.literal ? notaNumerica(nota) : nota);
                            return (
                              <Fragment key={lapso}>
                              <TableCell align="center" sx={estiloNC} title={noCursa ? "No cursa" : undefined}>
                                {estudiante && (soloLectura || noCursa || estudiante.lapsoRetiro ? valor || "—" : editing === key ? (
                                  <TextField
                                    size="small"
                                    placeholder={asignatura.literal ? "Nota" : "Nota o IN"}
                                    value={tempValue}
                                    autoFocus
                                    onChange={(e) => setTempValue(e.target.value)}
                                    onFocus={(e) => e.target.select()}
                                    onBlur={() => setEditing((actual) => actual === key ? null : actual)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Escape") {
                                        e.stopPropagation();
                                        setEditing(null);
                                      } else if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
                                        e.preventDefault();
                                        void handleSave(estudiante, fila, columna, lapso, e.key === "Tab" ? "derecha" : "abajo");
                                      }
                                    }}
                                    slotProps={{ htmlInput: { "aria-label": "Nota del lapso " + lapso } }}
                                    sx={{ "& input": { textAlign: "center", fontWeight: 600, py: 0.5, px: 0 } }}
                                  />
                                ) : (
                                  <Box
                                    component="button"
                                    type="button"
                                    aria-label={`Editar nota de ${estudiante.nombre} ${estudiante.apellido}, ${asignaturas[columna].nombre}, lapso ${lapso}`}
                                    onDoubleClick={() => empezarEdicion(estudiante, asignatura, lapso)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        empezarEdicion(estudiante, asignatura, lapso);
                                      }
                                    }}
                                    sx={{
                                      width: "100%", border: 0, borderRadius: 1, py: 0.25, cursor: "pointer",
                                      bgcolor: "transparent", color: "inherit", fontWeight: 600,
                                      "&:hover, &:focus-visible": { bgcolor: "primary.main", color: "primary.contrastText" },
                                    }}
                                  >
                                    {valor || "—"}
                                  </Box>
                                ))}
                              </TableCell>
                              {asignatura.literal && <TableCell align="center" sx={estiloNC}>{mostrarNota(literalDeNota(nota))}</TableCell>}
                              </Fragment>
                            );
                          })}
                          <TableCell align="center" sx={{ ...separador, ...estiloNC }}>
                            {estudiante && (mostrarNota(notas[3]) || "—")}
                          </TableCell>
                          {asignatura.literal && <TableCell align="center" sx={{ ...separador, ...estiloNC }}>{mostrarNota(literalDeNota(notas[3]))}</TableCell>}
                        </Fragment>
                      );
                    })}
                    {ENCABEZADOS_NOTAS.map((titulo, i) => (
                      <TableCell key={titulo} align="center">{mostrarNota(promedios[inicio + fila]?.[i] ?? null, true)}</TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
            {/* El pie comparte las columnas y el fondo de la sábana. */}
              <TableFooter sx={{ "& th, & td": { color: "text.primary", fontSize: "0.8rem" } }}>
                <TableRow>
                  <TableCell component="th" scope="row" colSpan={CANTIDAD_COLUMNAS_IDENTIDAD} sx={separador}>Docente por área de aprendizaje</TableCell>
                  {areas.map((area) => (
                    <TableCell key={area.id_rel_grado_asignatura} align="center" colSpan={columnasArea(area)} sx={{ ...separador, whiteSpace: "pre-line" }}>
                      {area.docentes.join("\n") || "Sin docente asignado"}
                    </TableCell>
                  ))}
                  <TableCell component="th" align="center" colSpan={4} rowSpan={2}>Promedios</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell component="th" scope="row" colSpan={CANTIDAD_COLUMNAS_IDENTIDAD} sx={separador}>Criterios / Área de aprendizaje</TableCell>
                  {areas.map((area) => (
                    <TableCell component="th" key={area.id_rel_grado_asignatura} align="center" colSpan={columnasArea(area)} sx={separador}>
                      {area.nombre}
                    </TableCell>
                  ))}
                </TableRow>
                <TableRow>
                  <TableCell colSpan={CANTIDAD_COLUMNAS_IDENTIDAD} sx={separador} />
                  {areas.flatMap((area) => ENCABEZADOS_NOTAS.map((titulo, columna) => (
                    <TableCell key={area.id_rel_grado_asignatura + "-" + titulo} align="center" colSpan={area.literal ? 2 : 1} sx={columna === 3 ? separador : undefined}>
                      {titulo}
                    </TableCell>
                  )))}
                  {ENCABEZADOS_NOTAS.map((titulo) => <TableCell key={titulo} align="center">{titulo}</TableCell>)}
                </TableRow>
                {criterios.map((criterio) => (
                  <TableRow key={criterio.etiqueta}>
                    <TableCell component="th" scope="row" colSpan={CANTIDAD_COLUMNAS_IDENTIDAD} sx={separador}>{criterio.etiqueta}</TableCell>
                    {areas.flatMap((area) => area.conteos.map((conteo, columna) => (
                      <TableCell key={area.id_rel_grado_asignatura + "-" + columna} align="center" colSpan={area.literal ? 2 : 1} sx={columna === 3 ? separador : undefined}>
                        {criterio.mostrar(conteo, data.retirosPorLapso[columna + 1] ?? 0)}
                      </TableCell>
                    )))}
                    {resumenPromedio.map((conteo, columna) => <TableCell key={columna} align="center">
                      {criterio.mostrar(conteo, data.retirosPorLapso[columna + 1] ?? 0)}
                    </TableCell>)}
                  </TableRow>
                ))}
              </TableFooter>
          </Table>
        </Box>
        <Box component={ScrollArea.Scrollbar} orientation="horizontal" sx={{ ...barra, height: ANCHO_BARRA }}>
          <ScrollArea.Thumb data-scroll-thumb="" />
        </Box>
        <Box component={ScrollArea.Scrollbar} orientation="vertical" sx={{ ...barra, width: ANCHO_BARRA }}>
          <ScrollArea.Thumb data-scroll-thumb="" />
        </Box>
        <Box component={ScrollArea.Corner} sx={{ bgcolor: "action.hover" }} />
      </Box>

      {alert && <AlertDemo duration={2000} action={alert} onClose={() => setAlert(null)} />}
    </>
  );
}
