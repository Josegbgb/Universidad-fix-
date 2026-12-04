import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, MenuItem, Stack, Tab, Tabs, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Typography, Checkbox, FormControlLabel, Switch,
} from "@mui/material";
import TelegramIcon from "@mui/icons-material/Telegram";
import {
  desvincularUsuario, enviarAvisoLibre, enviarRecordatorioNotasPendientes, etiquetaBot,
  etiquetaVinculo, generarCodigoUsuario, guardarPlantillaTelegram, nombreRol, obtenerComunicacion,
  obtenerDespachos, previsualizarRecordatorio, rolesTelegram, verificarBot,
  type BotTelegram, type DespachoTelegram, type DestinatarioTelegram, type PlantillaTelegram,
  type ResumenRecordatorio, type RolTelegram, type TelegramCodigo, type UsuarioTelegram,
} from "@/api/telegram";
import { PanelCodigoTelegram } from "./TelegramLinkSection";

type Datos = Awaited<ReturnType<typeof obtenerComunicacion>>;
type Panel = "enviar" | "plantillas" | "vinculaciones" | "historial";
type Confirmacion = { tipo: "libre"; roles: RolTelegram[]; texto: string }
  | { tipo: "recordatorio"; lapso: number; resumen: ResumenRecordatorio }
  | { tipo: "desvincular"; usuario: UsuarioTelegram };
const mensajeError = (error: unknown) => error instanceof Error ? error.message : "No se pudo completar la operación.";

function Roles<T extends DestinatarioTelegram>({ disponibles, valor, onChange, disabled }: {
  disponibles: readonly T[]; valor: T[]; onChange: (roles: T[]) => void; disabled?: boolean;
}) {
  return <Stack direction="row" columnGap={2} flexWrap="wrap">
    {disponibles.map((rol) => (
      <FormControlLabel key={rol} label={nombreRol[rol]} control={<Checkbox size="small" disabled={disabled}
        checked={valor.includes(rol)} onChange={(e) => onChange(e.target.checked ? [...valor, rol] : valor.filter((r) => r !== rol))} />} />
    ))}
  </Stack>;
}

function EditorPlantilla({ plantilla, guardando, onGuardar }: {
  plantilla: PlantillaTelegram; guardando: boolean; onGuardar: (plantilla: PlantillaTelegram) => void;
}) {
  const [borrador, setBorrador] = useState(plantilla);
  const modificada = borrador.texto.trim() !== plantilla.texto || borrador.activa !== plantilla.activa ||
    borrador.roles.length !== plantilla.roles.length || borrador.roles.some((r) => !plantilla.roles.includes(r));
  return <Stack spacing={2}>
    <FormControlLabel label={borrador.activa ? "Activada" : "Desactivada"} control={<Switch checked={borrador.activa}
      onChange={(e) => setBorrador((p) => ({ ...p, activa: e.target.checked }))} />} />
    <Box>
      <Typography variant="body2" fontWeight={600}>Destinatarios</Typography>
      <Roles disponibles={plantilla.permitidos} valor={borrador.roles}
        onChange={(roles) => setBorrador((p) => ({ ...p, roles }))} disabled={guardando} />
      {plantilla.evento === "carga_nota" && <Typography variant="caption" color="text.secondary">
        Estudiantes y representantes reciben solo las notas del estudiante al que corresponde el aviso.
      </Typography>}
    </Box>
    <TextField label="Texto de la plantilla" multiline minRows={4} value={borrador.texto}
      onChange={(e) => setBorrador((p) => ({ ...p, texto: e.target.value }))} inputProps={{ maxLength: 2000 }} />
    <Stack direction="row" gap={1} flexWrap="wrap" aria-label="Variables disponibles">
      {plantilla.variables.map((variable) => <Chip key={variable} clickable size="small" variant="outlined"
        label={`{{${variable}}}`} onClick={() => setBorrador((p) => ({ ...p, texto: `${p.texto} {{${variable}}}`.slice(0, 2000) }))} />)}
    </Stack>
    <Button variant="contained" sx={{ alignSelf: "flex-start" }}
      disabled={guardando || !modificada || !borrador.texto.trim() || (borrador.activa && !borrador.roles.length)}
      onClick={() => onGuardar(borrador)}>Guardar plantilla</Button>
  </Stack>;
}

const fechaCaracas = (valor: string) => new Date(valor.replace(" ", "T") + (valor.endsWith("Z") ? "" : "Z"))
  .toLocaleString("es-VE", { timeZone: "America/Caracas" });

export default function Comunicacion() {
  const [params, setParams] = useSearchParams();
  const solicitado = params.get("tab");
  const panel: Panel = solicitado === "plantillas" || solicitado === "vinculaciones" || solicitado === "historial" ? solicitado : "enviar";
  const [datos, setDatos] = useState<Datos>();
  const [bot, setBot] = useState<BotTelegram>();
  const [despachos, setDespachos] = useState<DespachoTelegram[]>([]);
  const [evento, setEvento] = useState("carga_nota");
  const [lapso, setLapso] = useState(1);
  const [publico, setPublico] = useState<RolTelegram[]>([]);
  const [texto, setTexto] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [rol, setRol] = useState<RolTelegram | "">("");
  const [confirmacion, setConfirmacion] = useState<Confirmacion | null>(null);
  const [codigo, setCodigo] = useState<{ usuario: UsuarioTelegram; datos: TelegramCodigo } | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  async function cargar() {
    setCargando(true);
    setError("");
    try {
      const respuesta = await obtenerComunicacion();
      setDatos(respuesta);
      setBot(respuesta.bot);
      setDespachos(respuesta.despachos);
    } catch (error) { setError(mensajeError(error)); }
    finally { setCargando(false); }
  }

  useEffect(() => { void cargar(); }, []);
  const hayPendientes = despachos.some((d) => d.pendientes > 0);
  useEffect(() => {
    if (!hayPendientes && panel !== "historial") return;
    let vigente = true;
    async function actualizarHistorial() {
      try {
        const filas = await obtenerDespachos();
        if (vigente) setDespachos(filas);
      } catch { /* Se conserva el último estado visible hasta que vuelva la conexión. */ }
    }
    void actualizarHistorial();
    const id = window.setInterval(() => void actualizarHistorial(), 4000);
    return () => { vigente = false; window.clearInterval(id); };
  }, [hayPendientes, panel]);

  async function operar(accion: () => Promise<void>) {
    setOcupado(true);
    setError("");
    setAviso("");
    try { await accion(); }
    catch (error) { setError(mensajeError(error)); }
    finally { setOcupado(false); }
  }

  async function confirmar() {
    if (!confirmacion) return;
    await operar(async () => {
      if (confirmacion.tipo === "desvincular") {
        await desvincularUsuario(confirmacion.usuario.id);
        setDatos((actual) => actual && { ...actual, usuarios: actual.usuarios.map((usuario) => usuario.id === confirmacion.usuario.id
          ? { ...usuario, estado: "sin_vincular", username: null, updated_at: null } : usuario) });
        setAviso("Cuenta desvinculada.");
      } else {
        const envio = confirmacion.tipo === "libre" ? await enviarAvisoLibre(confirmacion.roles, confirmacion.texto)
          : await enviarRecordatorioNotasPendientes(confirmacion.lapso);
        setDespachos((actual) => [envio, ...actual.filter((item) => item.id !== envio.id)]);
        setAviso(envio.pendientes ? `Envío #${envio.id} en cola para ${envio.pendientes} destinatario(s). Consulta el historial para ver la entrega.`
          : `Envío #${envio.id} registrado. No había cuentas disponibles para recibirlo.`);
        if (confirmacion.tipo === "libre") setTexto("");
      }
      setConfirmacion(null);
    });
  }

  const plantilla = datos?.plantillas.find((p) => p.evento === evento);
  const directorio = datos?.usuarios.filter((u) => (!rol || u.rol === rol) &&
    `${u.nombre} ${u.email} ${u.username ?? ""}`.toLowerCase().includes(busqueda.trim().toLowerCase())) ?? [];
  const audiencia = datos?.usuarios.filter((u) => publico.includes(u.rol)) ?? [];
  const disponibles = audiencia.filter((u) => u.estado === "vinculado").length;

  return <Stack spacing={2.5}>
    <Box>
      <Typography variant="h4" component="h1" fontWeight={700}>Comunicación</Typography>
      <Typography color="text.secondary">Gestiona los avisos del liceo y las cuentas vinculadas a Telegram.</Typography>
    </Box>
    <Card variant="outlined">
      <CardContent>
        <Stack direction="row" gap={2} alignItems="center" flexWrap="wrap">
          <TelegramIcon color="primary" />
          {bot && <Chip variant="outlined" color={bot.disponible ? "success" : "warning"} label={etiquetaBot[bot.estado]} />}
          {bot?.bot_username && <Typography color="text.secondary">@{bot.bot_username}</Typography>}
          <Box sx={{ flexGrow: 1 }} />
          <Button disabled={ocupado || cargando} onClick={() => void operar(async () => setBot(await verificarBot()))}>Verificar bot</Button>
          <Button disabled={ocupado || cargando} onClick={() => void cargar()}>Actualizar</Button>
        </Stack>
      </CardContent>
    </Card>
    {cargando && <CircularProgress size={24} aria-label="Cargando Comunicación" />}
    {error && <Alert severity="error" onClose={() => setError("")}>{error}</Alert>}
    {aviso && <Alert severity="success" onClose={() => setAviso("")}>{aviso}</Alert>}
    {datos && <>
      <Tabs value={panel} variant="scrollable" aria-label="Secciones de Comunicación"
        onChange={(_, siguiente: Panel) => { setParams({ tab: siguiente }); setError(""); }}>
        <Tab value="enviar" label="Enviar" />
        <Tab value="plantillas" label="Plantillas" />
        <Tab value="vinculaciones" label="Vinculaciones" />
        <Tab value="historial" label="Historial" />
      </Tabs>

      {panel === "enviar" && <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
        <Card variant="outlined"><CardContent><Stack spacing={2}>
          <Typography variant="h6" component="h2">Recordatorio de carga de notas</Typography>
          <Typography color="text.secondary">Avisa a los profesores que tienen calificaciones por registrar en el período activo.</Typography>
          <TextField select size="small" label="Lapso" value={lapso} onChange={(e) => setLapso(Number(e.target.value))}>
            {[1, 2, 3].map((n) => <MenuItem key={n} value={n}>Lapso {n}</MenuItem>)}
          </TextField>
          <Button variant="contained" disabled={ocupado || !bot?.disponible} sx={{ alignSelf: "flex-start" }}
            onClick={() => void operar(async () => {
              const resumen = await previsualizarRecordatorio(lapso);
              setConfirmacion({ tipo: "recordatorio", lapso, resumen });
            })}>Preparar recordatorio</Button>
        </Stack></CardContent></Card>
        <Card variant="outlined"><CardContent><Stack spacing={2}>
          <Typography variant="h6" component="h2">Aviso libre</Typography>
          <Roles disponibles={rolesTelegram} valor={publico} onChange={setPublico} />
          <TextField multiline minRows={4} label="Mensaje" value={texto} onChange={(e) => setTexto(e.target.value)}
            inputProps={{ maxLength: 4000 }} helperText={`${texto.length}/4000 · ${disponibles} cuenta(s) vinculada(s) de ${audiencia.length}`} />
          <Button variant="contained" disabled={ocupado || !bot?.disponible || !disponibles || !texto.trim()} sx={{ alignSelf: "flex-start" }}
            onClick={() => setConfirmacion({ tipo: "libre", roles: publico, texto: texto.trim() })}>Revisar aviso</Button>
        </Stack></CardContent></Card>
      </Box>}

      {panel === "plantillas" && plantilla && <Card variant="outlined"><CardContent><Stack spacing={2}>
        <TextField select size="small" label="Evento" value={evento} sx={{ maxWidth: 420 }} onChange={(e) => setEvento(e.target.value)}>
          {datos.plantillas.map((p) => <MenuItem key={p.evento} value={p.evento}>{p.titulo}</MenuItem>)}
        </TextField>
        <EditorPlantilla key={plantilla.evento} plantilla={plantilla} guardando={ocupado} onGuardar={(siguiente) => void operar(async () => {
          const guardada = await guardarPlantillaTelegram(siguiente);
          setDatos((actual) => actual && { ...actual, plantillas: actual.plantillas.map((p) => p.evento === guardada.evento ? guardada : p) });
          setAviso("Plantilla guardada. Se aplicará en los próximos avisos.");
        })} />
      </Stack></CardContent></Card>}

      {panel === "vinculaciones" && <Card variant="outlined"><CardContent><Stack spacing={2}>
        <Typography color="text.secondary">Cada usuario puede vincular su cuenta desde Mi Perfil. Si generas un código aquí, entrégalo únicamente a la persona seleccionada.</Typography>
        <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
          <TextField label="Buscar usuario" size="small" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          <TextField select label="Rol" size="small" value={rol} sx={{ minWidth: 165 }} onChange={(e) => setRol(e.target.value as RolTelegram | "")}>
            <MenuItem value="">Todos</MenuItem>
            {rolesTelegram.map((r) => <MenuItem key={r} value={r}>{nombreRol[r]}</MenuItem>)}
          </TextField>
          <Button component={Link} to="/admin/dashboard/usuario">Mi Usuario</Button>
        </Stack>
        <TableContainer sx={{ maxHeight: 565 }}>
          <Table size="small" stickyHeader aria-label="Vinculaciones por usuario">
            <TableHead><TableRow><TableCell>Usuario</TableCell><TableCell>Rol</TableCell><TableCell>Telegram</TableCell><TableCell align="right">Acciones</TableCell></TableRow></TableHead>
            <TableBody>
              {directorio.map((u) => <TableRow key={u.id} hover>
                <TableCell><Typography variant="body2" fontWeight={600}>{u.nombre}</Typography><Typography variant="caption" color="text.secondary">{u.email}</Typography></TableCell>
                <TableCell>{nombreRol[u.rol]}</TableCell>
                <TableCell><Stack spacing={0.5} alignItems="flex-start">
                  <Chip size="small" color={u.estado === "vinculado" ? "success" : "default"} label={etiquetaVinculo[u.estado]} />
                  {u.username && <Typography variant="caption" color="text.secondary">@{u.username}</Typography>}
                </Stack></TableCell>
                <TableCell align="right">
                  <Button size="small" disabled={ocupado || !bot?.disponible} onClick={() => void operar(async () =>
                    setCodigo({ usuario: u, datos: await generarCodigoUsuario(u.id) }))}>
                    {u.estado === "sin_vincular" ? "Generar código" : "Cambiar cuenta"}
                  </Button>
                  {u.estado !== "sin_vincular" && <Button size="small" color="error" disabled={ocupado}
                    onClick={() => setConfirmacion({ tipo: "desvincular", usuario: u })}>Desvincular</Button>}
                </TableCell>
              </TableRow>)}
              {!directorio.length && <TableRow><TableCell colSpan={4}>No hay usuarios que coincidan.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
      </Stack></CardContent></Card>}

      {panel === "historial" && <Card variant="outlined"><CardContent>
        <TableContainer><Table size="small" aria-label="Historial de envíos de Telegram">
          <TableHead><TableRow>
            <TableCell>Envío</TableCell><TableCell>Fecha</TableCell><TableCell align="right">Destinatarios</TableCell>
            <TableCell align="right">Entregados</TableCell><TableCell align="right">En cola</TableCell>
            <TableCell align="right">Sin vínculo disponible</TableCell><TableCell align="right">Fallidos</TableCell>
          </TableRow></TableHead>
          <TableBody>{despachos.map((d) => <TableRow key={d.id}>
            <TableCell>#{d.id} · {datos.plantillas.find((p) => p.evento === d.evento)?.titulo ?? "Aviso libre"}</TableCell>
            <TableCell>{fechaCaracas(d.creado_at)}</TableCell><TableCell align="right">{d.destinatarios}</TableCell>
            <TableCell align="right">{d.enviados}</TableCell><TableCell align="right">{d.pendientes}</TableCell>
            <TableCell align="right">{d.sinTelegram}</TableCell><TableCell align="right">{d.fallidos}</TableCell>
          </TableRow>)}
          {!despachos.length && <TableRow><TableCell colSpan={7}>Todavía no hay envíos registrados.</TableCell></TableRow>}</TableBody>
        </Table></TableContainer>
      </CardContent></Card>}
    </>}

    <Dialog open={Boolean(codigo)} onClose={() => setCodigo(null)} fullWidth maxWidth="sm">
      <DialogTitle>Código para {codigo?.usuario.nombre}</DialogTitle>
      <DialogContent>{codigo && <PanelCodigoTelegram key={codigo.datos.codigo} codigo={codigo.datos} />}</DialogContent>
      <DialogActions><Button onClick={() => setCodigo(null)}>Cerrar</Button></DialogActions>
    </Dialog>
    <Dialog open={Boolean(confirmacion)} onClose={ocupado ? undefined : () => setConfirmacion(null)} fullWidth maxWidth="sm">
      <DialogTitle>{confirmacion?.tipo === "desvincular" ? "Desvincular Telegram" : "Confirmar envío"}</DialogTitle>
      <DialogContent>
        {confirmacion?.tipo === "desvincular" && <Typography>Se quitará el vínculo de {confirmacion.usuario.nombre}. Podrá vincular otra cuenta con un código nuevo.</Typography>}
        {confirmacion?.tipo === "libre" && <>
          <Typography variant="body2" gutterBottom>Destinatarios · {confirmacion.roles.map((r) => nombreRol[r]).join(", ")}</Typography>
          <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{confirmacion.texto}</Typography>
        </>}
        {confirmacion?.tipo === "recordatorio" && <Stack spacing={1}>
          <Typography>{confirmacion.resumen.periodo} · Lapso {confirmacion.lapso}</Typography>
          <Typography>{confirmacion.resumen.cantidad} calificaciones pendientes. {confirmacion.resumen.vinculados} de {confirmacion.resumen.destinatarios} profesores tienen un vínculo disponible.</Typography>
          {!confirmacion.resumen.activa && <Alert severity="warning">Activa la plantilla de recordatorio para enviar este aviso.</Alert>}
        </Stack>}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button disabled={ocupado} onClick={() => setConfirmacion(null)}>Cancelar</Button>
        <Button variant="contained" disabled={ocupado || (confirmacion?.tipo === "recordatorio" && (!confirmacion.resumen.activa || !confirmacion.resumen.vinculados))}
          color={confirmacion?.tipo === "desvincular" ? "error" : "primary"} onClick={() => void confirmar()}>
          {confirmacion?.tipo === "desvincular" ? "Desvincular" : "Enviar por Telegram"}
        </Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}
