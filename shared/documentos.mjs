export const TIPOS_DOCUMENTO = /** @type {const} */ (["V", "CE", "P"]);

export function separarDocumento(valor) {
  const texto = String(valor ?? "").trim();
  const prefijo = /^(CE|P|V|E)[\s-]+(.*)$/i.exec(texto);
  return {
    tipo: prefijo?.[1].toUpperCase() ?? "V",
    numero: prefijo?.[2] ?? texto,
  };
}

// V conserva el formato numérico histórico. El prefijo conserva los ceros de CE y P en SQLite.
export function documentoParaGuardar(valor, tipoSolicitado) {
  const documento = separarDocumento(valor);
  const tipo = tipoSolicitado ?? documento.tipo;
  const numero = (tipoSolicitado ? String(valor ?? "").trim() : documento.numero).toUpperCase();
  if (tipo === "V") {
    if (!/^(?:\d{1,12}|\d{1,3}(?:\.\d{3}){1,3})$/.test(numero)) return null;
    const cedula = Number(numero.replace(/\./g, ""));
    return cedula > 0 ? cedula : null;
  }
  if ((tipo === "CE" || tipo === "P") && /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(numero) && numero.length <= 25) {
    return `${tipo} ${numero}`;
  }
  return null;
}

export function formatearDocumento(valor) {
  const { tipo, numero } = separarDocumento(valor);
  if (!numero) return "";
  if (tipo === "V" || tipo === "E") {
    return `${tipo} ${numero.replace(/\./g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
  }
  return `${tipo} ${numero}`;
}
