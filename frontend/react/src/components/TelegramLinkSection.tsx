import { useEffect, useState } from "react";
import { Alert, Box, Button, Chip, Divider, Stack, Typography } from "@mui/material";
import TelegramIcon from "@mui/icons-material/Telegram";
import { etiquetaBot, etiquetaVinculo, generarCodigoTelegram, obtenerEstadoTelegram, desvincularTelegram,
  type TelegramCodigo, type TelegramEstado } from "@/api/telegram";

export function PanelCodigoTelegram({ codigo }: { codigo: TelegramCodigo }) {
  const [copiado, setCopiado] = useState(false);
  const comando = `/vincular ${codigo.codigo}`;
  return (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 2 }}>
      <Stack spacing={1.5}>
        <Typography variant="body2">{codigo.instrucciones}</Typography>
        <Typography component="code" variant="h6" sx={{ fontFamily: "monospace", userSelect: "all" }}>{comando}</Typography>
        <Typography variant="caption" color="text.secondary">
          Vence el {new Date(codigo.expira_at).toLocaleString("es-VE", { timeZone: "America/Caracas" })}.
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {codigo.enlace && <Button href={codigo.enlace} target="_blank" rel="noopener noreferrer" variant="contained" startIcon={<TelegramIcon />}>Abrir Telegram</Button>}
          <Button variant="outlined" onClick={async () => {
            try { await navigator.clipboard.writeText(comando); setCopiado(true); }
            catch { setCopiado(false); }
          }}>{copiado ? "Comando copiado" : "Copiar comando"}</Button>
        </Stack>
      </Stack>
    </Box>
  );
}

export default function TelegramLinkSection() {
  const [codigo, setCodigo] = useState<TelegramCodigo | null>(null);
  const [estado, setEstado] = useState<TelegramEstado>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let vigente = true;
    async function consultar() {
      try {
        const datos = await obtenerEstadoTelegram();
        if (vigente) {
          setEstado(datos);
          setError("");
        }
      } catch {
        if (vigente) setError("No se pudo consultar tu vínculo de Telegram.");
      }
    }
    void consultar();
    const alVolver = () => { if (document.visibilityState === "visible") void consultar(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { vigente = false; document.removeEventListener("visibilitychange", alVolver); };
  }, []);

  async function operar(accion: "generar" | "desvincular" | "consultar") {
    if (accion === "desvincular" && !window.confirm("¿Desvincular tu cuenta de Telegram?")) return;
    setError("");
    setLoading(true);
    try {
      if (accion === "generar") setCodigo(await generarCodigoTelegram());
      else {
        const datos = await (accion === "desvincular" ? desvincularTelegram() : obtenerEstadoTelegram());
        setEstado(datos);
        if (!datos.vinculado || datos.data?.updated_at !== estado?.data?.updated_at) setCodigo(null);
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo completar la operación.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Box sx={{ mt: 4 }}>
      <Divider sx={{ mb: 3 }} />
      <Stack spacing={2}>
        <Typography variant="h6" fontWeight={700}>Telegram</Typography>
        {estado && <Stack direction="row" gap={1} flexWrap="wrap">
          <Chip size="small" color={estado.vinculacion === "vinculado" ? "success" : "default"} label={etiquetaVinculo[estado.vinculacion]} />
          <Chip size="small" variant="outlined" label={etiquetaBot[estado.bot.estado]} />
          {estado.data?.username && <Typography variant="body2" color="text.secondary">@{estado.data.username}</Typography>}
        </Stack>}
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="outlined" startIcon={<TelegramIcon />} disabled={loading || !estado?.bot.disponible}
            onClick={() => void operar("generar")}>{estado?.vinculado ? "Cambiar cuenta de Telegram" : "Vincular Telegram"}</Button>
          <Button disabled={loading} onClick={() => void operar("consultar")}>Consultar estado</Button>
          {estado?.vinculado && <Button color="error" disabled={loading} onClick={() => void operar("desvincular")}>Desvincular</Button>}
        </Stack>
        {codigo && <PanelCodigoTelegram key={codigo.codigo} codigo={codigo} />}
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </Box>
  );
}
