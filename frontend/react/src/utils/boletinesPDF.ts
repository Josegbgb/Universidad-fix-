import jsPDF from "jspdf";
import { separarDocumento } from "@documentos";
import type { DatosBoletines } from "@/api/boletines";
import { CODIGO_PLANTEL, NOMBRE_PLANTEL } from "./datosInstitucion";
import { cargarEscudoLiceo } from "./escudoLiceo";
import logo from "../../public/LOGO_LICEO.png";

type Boletin = DatosBoletines["boletines"][number];
type Nota = Boletin["areas"][number]["notas"][number];
type Estilo = { tamano?: number; negrita?: boolean; alinear?: "left" | "center" | "right"; ancho?: number };

const COLUMNAS = [107, 135, 163, 196];
const LAPSOS = ["Primero", "Segundo", "Tercero", "Definitiva"];
const MESES = ["Octubre", "Diciembre", "Enero", "Junio"];
const IZQUIERDA = 4.5;
const DERECHA = 211.4;

const imprimirNota = (nota: Nota) => typeof nota === "number" ? String(Math.round(nota)).padStart(2, "0") : nota ?? "";
const mayusculas = (texto: string) => texto.toLocaleUpperCase("es-VE");

function rotular(doc: jsPDF, texto: string, x: number, y: number, opciones: Estilo = {}) {
  if (!texto) return;
  const { tamano = 8.2, negrita = false, alinear = "left", ancho } = opciones;
  doc.setFont("helvetica", negrita ? "bold" : "normal").setFontSize(tamano);
  const anchoTexto = doc.getTextWidth(texto);
  // Los nombres extensos se ajustan a su casilla. Las coordenadas se mantienen para los dos boletines.
  if (ancho && anchoTexto > ancho) doc.setFontSize(tamano * ancho / anchoTexto);
  doc.text(texto, x, y, { align: alinear });
}

function dibujarBoletin(doc: jsPDF, datos: DatosBoletines, boletin: Boletin, escudo: string, inicio: number) {
  const cuadro = DERECHA - IZQUIERDA;
  const { width, height } = doc.getImageProperties(escudo);
  const escala = 14 / Math.max(width, height);
  doc.addImage(escudo, "PNG", 6.2, inicio + 6.4, width * escala, height * escala, "escudoLiceo");
  const texto = (contenido: string, x: number, y: number, opciones?: Estilo) => rotular(doc, contenido, x, inicio + y, opciones);
  const centrado: Estilo = { alinear: "center" };
  const encabezado: Estilo = { negrita: true, alinear: "center" };
  const etiqueta: Estilo = { negrita: true };

  // Encabezado de la institución, datos del estudiante y número de lista.
  texto(NOMBRE_PLANTEL, 111, 17.5, { ...encabezado, tamano: 8.5, ancho: 173 });
  texto("Código Plantel:", 17.7, 23.8, etiqueta);
  texto(CODIGO_PLANTEL, 45.5, 23.8, etiqueta);
  texto("Cédula:", 17.7, 28, etiqueta);
  const documento = separarDocumento(boletin.cedula);
  texto(documento.tipo === "V" ? documento.numero.replace(/\./g, "") : documento.tipo + " " + documento.numero,
    45.5, 28, { ancho: 44 });
  texto("Estudiante:", 17.7, 32.2, etiqueta);
  texto(mayusculas(boletin.apellido + " " + boletin.nombre), 103.5, 32.2, { ...centrado, ancho: 120 });
  doc.setDrawColor(0).setLineWidth(0.15).line(43.5, inicio + 33.2, 163.5, inicio + 33.2);

  doc.setFillColor(208, 208, 208).rect(95, inicio + 21.2, 59, 4.35, "F");
  texto("BOLETÍN DE CALIFICACIONES", 124.5, 24.4, { ...encabezado, tamano: 8.4 });
  texto("Año Escolar:", 172, 27.2);
  texto(datos.periodo, 200, 27.2, { ...centrado, ancho: 22 });
  texto("Año Sección", 172, 31.1);
  texto(String(datos.anio) + "° " + datos.seccion, 200, 31.1, { ...centrado, ancho: 22 });
  texto("N°", 185, 35);
  texto(String(boletin.orden), 200, 35, centrado);

  // Las áreas, los tres lapsos y la definitiva comparten la misma cuadrícula sin bordes.
  texto("AREAS DE FORMACIÓN", IZQUIERDA, 39.2, etiqueta);
  texto("EVALUACIÓN DE LAPSO", 151.5, 39.2, encabezado);
  LAPSOS.forEach((lapso, i) => texto(lapso, COLUMNAS[i], 43.2, encabezado));
  const pasoArea = Math.min(4.25, 43 / Math.max(1, boletin.areas.length));
  boletin.areas.forEach((area, fila) => {
    const y = 47.1 + fila * pasoArea;
    const tamano = Math.min(8.3, pasoArea * 2.4);
    texto(mayusculas(area.nombre), IZQUIERDA, y, { tamano, ancho: 91 });
    area.notas.forEach((nota, i) => texto(imprimirNota(nota), COLUMNAS[i], y, { ...centrado, tamano }));
  });
  texto("Promedio", 93, 94, { ...etiqueta, alinear: "right" });
  boletin.promedios.forEach((nota, i) => texto(imprimirNota(nota), COLUMNAS[i], 94, encabezado));

  // Las fases de pendientes se imprimen en el orden del formato original.
  texto("Asignatura Pendiente(s)", 93, 102.5, { ...etiqueta, alinear: "right" });
  MESES.forEach((mes, i) => texto(mes, COLUMNAS[i], 102.5, encabezado));
  const nombresDuplicados = new Map<string, number>();
  for (const materia of boletin.pendientes) nombresDuplicados.set(materia.nombre, (nombresDuplicados.get(materia.nombre) ?? 0) + 1);
  const pasoPendiente = Math.min(4.1, 9 / Math.max(1, boletin.pendientes.length));
  boletin.pendientes.forEach((materia, fila) => {
    const y = 106.7 + fila * pasoPendiente;
    const tamano = Math.min(8.2, pasoPendiente * 2.5);
    const nombre = nombresDuplicados.get(materia.nombre) === 1 ? materia.nombre : materia.nombre + " (" + materia.anioOrigen + "°)";
    texto(mayusculas(nombre), IZQUIERDA, y, { ancho: 89, tamano });
    materia.notas.forEach((nota, i) => texto(imprimirNota(nota), COLUMNAS[i], y, { ...centrado, tamano }));
  });

  // El casillero queda disponible para escribir la actuación. El orientador sale de esa sección y período.
  doc.setLineWidth(0.24).rect(IZQUIERDA, inicio + 116.2, cuadro, 16.8);
  texto("Actuación del Estudiante:", 5.6, 120.25);
  texto("Docente Orientador", 143.2, 131.1, etiqueta);
  texto(mayusculas(datos.orientador ?? ""), 193.2, 131.1, { ...encabezado, ancho: 34.8 });
}

// Cada media carta es independiente. Una selección impar conserva libre la última mitad.
export async function descargarBoletinesPDF(datos: DatosBoletines, individual: boolean) {
  if (!datos.boletines.length) throw new Error("No hay estudiantes matriculados para generar boletines.");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "letter" });
  const mediaHoja = doc.internal.pageSize.getHeight() / 2;
  const escudo = await cargarEscudoLiceo(logo, true);
  datos.boletines.forEach((boletin, indice) => {
    if (indice && indice % 2 === 0) doc.addPage();
    dibujarBoletin(doc, datos, boletin, escudo, (indice % 2) * mediaHoja);
  });
  doc.setProperties({ title: "Boletín de calificaciones · " + datos.periodo });
  const prefijo = individual ? "boletin" : "boletines";
  const sufijo = individual ? "-" + datos.boletines[0].orden : "";
  doc.save(prefijo + "-" + datos.periodo + "-" + datos.anio + datos.seccion + sufijo + ".pdf");
}
