export const TIPOS_DOCUMENTO: readonly ["V", "CE", "P"];
export type TipoDocumento = typeof TIPOS_DOCUMENTO[number];
export type Documento = string | number;
export function separarDocumento(valor: Documento | null | undefined): { tipo: TipoDocumento | "E"; numero: string };
export function documentoParaGuardar(valor: Documento | null | undefined, tipoSolicitado?: TipoDocumento): Documento | null;
export function formatearDocumento(valor: Documento | null | undefined): string;
