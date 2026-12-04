// Recorta el margen transparente sin deformar el escudo. La versión gris se usa en el boletín impreso.
export async function cargarEscudoLiceo(url: string, gris = false): Promise<string> {
  const imagen = new Image();
  imagen.src = url;
  await imagen.decode();

  const canvas = document.createElement("canvas");
  const ancho = canvas.width = imagen.naturalWidth;
  const alto = canvas.height = imagen.naturalHeight;
  const contexto = canvas.getContext("2d");
  if (!contexto) throw new Error("No se pudo preparar el escudo del liceo.");

  contexto.drawImage(imagen, 0, 0);
  const { data: pixeles } = contexto.getImageData(0, 0, ancho, alto);
  let izquierda = ancho;
  let arriba = alto;
  let derecha = -1;
  let abajo = -1;
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      if (pixeles[(y * ancho + x) * 4 + 3] < 8) continue;
      izquierda = Math.min(izquierda, x);
      arriba = Math.min(arriba, y);
      derecha = Math.max(derecha, x);
      abajo = Math.max(abajo, y);
    }
  }
  if (derecha < izquierda) throw new Error("El archivo del escudo no tiene contenido visible.");
  const anchoVisible = canvas.width = derecha - izquierda + 1;
  const altoVisible = canvas.height = abajo - arriba + 1;
  if (gris) contexto.filter = "grayscale(1)";
  contexto.drawImage(imagen, izquierda, arriba, anchoVisible, altoVisible, 0, 0, anchoVisible, altoVisible);
  return canvas.toDataURL("image/png");
}
