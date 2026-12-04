import { jsPDF } from "jspdf";

const propiedadesDeColor = ["color", "background-color", "background-image", "box-shadow", "text-shadow",
  "border-top-color", "border-right-color", "border-bottom-color", "border-left-color", "text-decoration-color",
  "-webkit-text-stroke-color", "fill", "stroke"];

// html2canvas necesita colores sRGB. Chrome convierte los colores modernos sin modificar la vista del usuario.
function prepararColores(documento: Document, clon: HTMLElement) {
  const ventana = documento.defaultView;
  const muestra = documento.createElement("canvas");
  muestra.width = muestra.height = 1;
  const pixeles = muestra.getContext("2d", { willReadFrequently: true });
  if (!ventana || !pixeles) return;
  const colores = new Map<string, string>();
  const modernColor = /\b(?:oklch|oklab|lch|lab|color)\([^()]+\)/g;
  for (const elemento of [clon, ...clon.querySelectorAll<HTMLElement | SVGElement>("*")]) {
    const estilo = ventana.getComputedStyle(elemento);
    const ajustados = propiedadesDeColor.map((propiedad) => {
      const valor = estilo.getPropertyValue(propiedad);
      return [propiedad, valor, valor.replace(modernColor, (color) => {
        const convertido = colores.get(color);
        if (convertido) return convertido;
        pixeles.clearRect(0, 0, 1, 1);
        pixeles.fillStyle = color;
        pixeles.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = pixeles.getImageData(0, 0, 1, 1).data;
        const rgba = `rgba(${r},${g},${b},${a / 255})`;
        colores.set(color, rgba);
        return rgba;
      })];
    });
    for (const [propiedad, original, valor] of ajustados) {
      if (valor !== original) elemento.style.setProperty(propiedad, valor, "important");
    }
  }
}

// Se captura el DOM ya filtrado y medido por el navegador. Se conserva el tema y el ancho de la vista.
export async function exportarTableroPDF(tablero: HTMLElement, nombre: string, fondo: string) {
  const [html2canvas] = await Promise.all([
    import("html2canvas").then((modulo) => modulo.default),
    document.fonts.ready,
  ]);
  const rect = tablero.getBoundingClientRect();
  if (!rect.width || !rect.height) throw new Error("El tablero no está disponible para exportar.");
  const dimensionesTablas = [...tablero.querySelectorAll("table")].map((tabla) => ({
    ancho: tabla.getBoundingClientRect().width,
    columnas: [...(tabla.tHead?.rows[0]?.cells ?? [])].map((celda) => ({
      ancho: celda.getBoundingClientRect().width,
      cantidad: celda.colSpan,
    })),
  }));

  // Una página puede acabar entre paneles o gráficos. Las tablas conservan su paginación y su scroll.
  const cortes = [...tablero.querySelectorAll(".MuiCard-root, section > *"), ...tablero.children]
    .flatMap((elemento) => {
      const caja = elemento.getBoundingClientRect();
      return [caja.top - rect.top, caja.bottom - rect.top];
    }).filter((y) => y > 0 && y < rect.height).sort((a, b) => b - a);
  const lienzo = await html2canvas(tablero, {
    backgroundColor: fondo,
    foreignObjectRendering: true,
    logging: false,
    scrollX: 0,
    scrollY: 0,
    width: Math.ceil(rect.width),
    height: Math.ceil(rect.height),
    onclone(documento, clon) {
      // El renderizador nativo recibe solo el tablero. Se lleva al origen del lienzo fuera de la barra lateral.
      Object.assign(clon.style, { position: "fixed", top: "0", left: "0", margin: "0", width: `${rect.width}px` });
      for (const filtro of clon.querySelectorAll("input")) filtro.setAttribute("value", filtro.value);
      // Se fijan los anchos que ya tenía la tabla desplazable para que el SVG no comprima sus columnas.
      [...clon.querySelectorAll("table")].forEach((tabla, indice) => {
        const { ancho, columnas } = dimensionesTablas[indice];
        if (!ancho) return;
        Object.assign(tabla.style, { width: `${ancho}px`, minWidth: `${ancho}px`, maxWidth: `${ancho}px` });
        if (!columnas.length || columnas.some((columna) => columna.cantidad !== 1) || tabla.querySelector("colgroup")) return;
        tabla.style.tableLayout = "fixed";
        const grupo = documento.createElement("colgroup");
        for (const columna of columnas) {
          const col = documento.createElement("col");
          col.style.width = `${columna.ancho}px`;
          grupo.appendChild(col);
        }
        tabla.prepend(grupo);
      });
      // El SVG no guarda el scroll interno. Traslada el contenido y mantiene fijos los encabezados de las tablas.
      for (const region of clon.querySelectorAll<HTMLElement>('[role="region"]')) {
        const { scrollTop, scrollLeft } = region;
        const contenido = region.firstElementChild as HTMLElement | null;
        if (!contenido || (!scrollTop && !scrollLeft)) continue;
        contenido.style.translate = `${-scrollLeft}px ${-scrollTop}px`;
        if (scrollTop) for (const cabecera of contenido.querySelectorAll<HTMLElement>(".MuiTableCell-stickyHeader")) {
          Object.assign(cabecera.style, { position: "relative", inset: "auto", translate: `0 ${scrollTop}px` });
        }
        region.scrollTo(0, 0);
      }
      prepararColores(documento, clon);
    },
    scale: Math.min(2, 14_000 / Math.max(rect.width, rect.height), Math.sqrt(32_000_000 / (rect.width * rect.height))),
    useCORS: true,
  });
  const pdf = new jsPDF({ orientation: rect.width > 790 ? "landscape" : "portrait", unit: "mm", format: "a4", compress: true });
  const margen = 7;
  const ancho = pdf.internal.pageSize.getWidth() - margen * 2;
  const alto = pdf.internal.pageSize.getHeight() - margen * 2;
  const pixelesPorPagina = Math.max(1, Math.floor(alto * lienzo.width / ancho));
  const escala = lienzo.height / rect.height;
  const cortesPixeles = cortes.map((y) => Math.round(y * escala));
  const pagina = document.createElement("canvas");
  pagina.width = lienzo.width;

  for (let inicio = 0; inicio < lienzo.height;) {
    const limite = Math.min(lienzo.height, inicio + pixelesPorPagina);
    const corte = limite === lienzo.height ? limite
      : cortesPixeles.find((y) => y <= limite && y >= inicio + pixelesPorPagina * 0.2) ?? limite;
    pagina.height = corte - inicio;
    const contexto = pagina.getContext("2d");
    if (!contexto) throw new Error("No se pudo preparar la página del PDF.");
    contexto.drawImage(lienzo, 0, inicio, pagina.width, pagina.height, 0, 0, pagina.width, pagina.height);
    if (inicio > 0) pdf.addPage();
    pdf.addImage(pagina.toDataURL("image/png"), "PNG", margen, margen, ancho, pagina.height * ancho / pagina.width);
    inicio = corte;
  }
  pdf.setProperties({ title: "Estadísticas académicas" });
  pdf.save(nombre);
}
