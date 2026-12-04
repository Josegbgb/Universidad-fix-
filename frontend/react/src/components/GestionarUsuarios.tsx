import { useEffect, useState } from "react";
import { Alert, Box, Button, Chip, MenuItem, Paper, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TableSortLabel, TextField, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import { fetchWithAuth } from "@/api/apiClient";
import { formatearDocumento, type Documento } from "@documentos";
import { OptionsModal } from "./ui/BasicModal";

type Usuario = {
  id: number;
  email: string;
  role: "estudiante" | "profesor" | "admin";
  activo: number;
  egresado: number;
  perfil_inactivo: number;
  created_at: string;
  nombre: string | null;
  apellido: string | null;
  cedula: Documento | null;
};

const roles = { estudiante: "Estudiantes", profesor: "Profesores", admin: "Administradores" };
const nombre = (u: Usuario) => [u.nombre, u.apellido].filter(Boolean).join(" ") || u.email;
const documento = (u: Usuario) => u.cedula == null ? "—" : formatearDocumento(u.cedula);
const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const columnas = [
  { titulo: "Nombre", valor: nombre },
  { titulo: "Correo", valor: (u: Usuario) => u.email },
  { titulo: "Documento", valor: documento },
  { titulo: "Estado", valor: (u: Usuario) => u.activo },
  { titulo: "Fecha de creación", valor: (u: Usuario) => u.created_at },
];

export default function GestionarUsuarios() {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [rol, setRol] = useState<Usuario["role"]>("estudiante");
  const [busqueda, setBusqueda] = useState("");
  const [orden, setOrden] = useState<{ columna: number; direccion: "asc" | "desc" }>({ columna: 0, direccion: "asc" });
  const [seleccion, setSeleccion] = useState<{ usuario: Usuario; accion: "toggle" | "reset" } | null>(null);
  const [cargando, setCargando] = useState(true);
  const [operando, setOperando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  async function cargar() {
    setCargando(true);
    try {
      const correo = encodeURIComponent(localStorage.getItem("email") ?? "");
      const res = await fetchWithAuth("http://localhost:1234/api/users/users?emailExcluir=" + correo);
      if (!res.ok) throw new Error("No se pudo consultar la lista de usuarios.");
      setUsuarios((await res.json()).body);
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo consultar la lista de usuarios.");
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => { void cargar(); }, []);

  async function confirmar() {
    if (!seleccion || operando) return;
    setOperando(true);
    setError("");
    setAviso("");
    const { usuario, accion } = seleccion;
    try {
      const ruta = accion === "toggle" ? "status" : "reset-password";
      const res = await fetchWithAuth("http://localhost:1234/api/users/" + ruta + "/" + usuario.id, { method: "PATCH" });
      if (!res.ok) throw new Error((await res.json()).body?.error ?? "No se pudo completar la acción.");
      setSeleccion(null);
      if (accion === "toggle") {
        await cargar();
        setAviso("Estado actualizado.");
      } else {
        setAviso("Contraseña temporal generada.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo completar la acción.");
    } finally {
      setOperando(false);
    }
  }

  // Se muestran todas las coincidencias del rol en un contenedor de altura limitada.
  const terminos = normalizar(busqueda.trim()).split(/\s+/).filter(Boolean);
  const visibles = usuarios.filter((u) => {
    if (u.role !== rol) return false;
    const ficha = normalizar([nombre(u), u.email, u.cedula, documento(u)].join(" "));
    return terminos.every((termino) => ficha.includes(termino));
  }).sort((a, b) => {
    const valor = columnas[orden.columna].valor;
    const diferencia = String(valor(a)).localeCompare(String(valor(b)), "es", { numeric: true, sensitivity: "base" });
    return orden.direccion === "asc" ? diferencia : -diferencia;
  });

  const tituloAccion = seleccion?.accion === "toggle"
    ? seleccion.usuario.activo ? "Desactivar usuario" : "Activar usuario"
    : "Restablecer contraseña";

  return (
    <Box sx={{ p: { xs: 1, sm: 3 } }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap", mb: 3, pb: 2, borderBottom: 1, borderColor: "divider" }}>
        <Typography variant="h5" component="h1" fontWeight="bold" sx={{ flexGrow: 1 }}>Gestión de Usuarios</Typography>
        <Button component={Link} variant="outlined" to="/admin/dashboard/comunicacion?tab=enviar">Recordatorios y avisos</Button>
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2, mb: 2 }}>
        <TextField select size="small" label="Rol" value={rol} sx={{ minWidth: 170 }}
          onChange={(e) => setRol(e.target.value as Usuario["role"])}>
          {Object.entries(roles).map(([rol, etiqueta]) => <MenuItem key={rol} value={rol}>{etiqueta}</MenuItem>)}
        </TextField>
        <TextField size="small" type="search" label="Buscar usuario" placeholder="Nombre, documento o correo"
          value={busqueda} onChange={(e) => setBusqueda(e.target.value)} sx={{ flex: "1 1 230px", maxWidth: 370 }} />
        <Typography color="text.secondary" variant="body2" aria-live="polite">
          {cargando ? "Cargando usuarios…" : visibles.length + (visibles.length === 1 ? " usuario" : " usuarios")}
        </Typography>
      </Box>
      {error && !seleccion && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {aviso && <Alert severity="success" onClose={() => setAviso("")} sx={{ mb: 2 }}>{aviso}</Alert>}
      <TableContainer key={rol} component={Paper} role="region" aria-label="Lista de usuarios" tabIndex={0}
        sx={{ maxHeight: { xs: "55dvh", md: "min(65dvh, 650px)" }, overflow: "auto", borderRadius: 2, boxShadow: 3 }}>
        <Table stickyHeader size="small" sx={{ tableLayout: "auto", minWidth: 650 }}>
          <TableHead>
            <TableRow>
              {columnas.map(({ titulo }, columna) => (
                <TableCell key={titulo} sortDirection={columna === orden.columna ? orden.direccion : false}>
                  <TableSortLabel active={orden.columna === columna} direction={orden.columna === columna ? orden.direccion : "asc"}
                    onClick={() => setOrden({ columna, direccion: orden.columna === columna && orden.direccion === "asc" ? "desc" : "asc" })}>
                    <strong>{titulo}</strong>
                  </TableSortLabel>
                </TableCell>
              ))}
              <TableCell align="center"><strong>Acciones</strong></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {!cargando && !visibles.length && (
              <TableRow><TableCell colSpan={6} align="center">No hay usuarios que coincidan con la búsqueda.</TableCell></TableRow>
            )}
            {visibles.map((u) => (
              <TableRow key={u.id} hover>
                <TableCell>{nombre(u)}</TableCell>
                <TableCell sx={{ overflowWrap: "anywhere" }}>{u.email}</TableCell>
                <TableCell sx={{ whiteSpace: "nowrap" }}>{documento(u)}</TableCell>
                <TableCell><Chip size="small" color={u.activo ? "success" : "default"}
                  label={u.egresado ? "Egresado · Inactivo" : u.activo ? "Activo" : "Inactivo"} /></TableCell>
                <TableCell>{new Date(u.created_at).toLocaleDateString("es-VE")}</TableCell>
                <TableCell align="center">
                  <Box sx={{ display: "flex", justifyContent: "center", gap: 0.75, flexWrap: "wrap", minWidth: 160 }}>
                    <Button size="small" variant="outlined" color={u.activo ? "error" : "success"}
                      disabled={Boolean(u.egresado || u.perfil_inactivo) || u.role === "admin"}
                      onClick={() => { setError(""); setSeleccion({ usuario: u, accion: "toggle" }); }}>
                      {u.activo ? "Desactivar" : "Activar"}
                    </Button>
                    <Button size="small" variant="outlined" color="warning"
                      onClick={() => { setError(""); setSeleccion({ usuario: u, accion: "reset" }); }}>
                      Restablecer contraseña
                    </Button>
                  </Box>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <OptionsModal open={Boolean(seleccion)} onClose={() => { if (!operando) { setSeleccion(null); setError(""); } }}
        title={tituloAccion}
        content={seleccion && <Box sx={{ p: 2 }}>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Typography>¿Deseas {tituloAccion.toLowerCase()} para <strong>{nombre(seleccion.usuario)}</strong>?</Typography>
          {seleccion.accion === "reset" && <Typography color="text.secondary">
            Se generará una contraseña temporal basada en su documento.
          </Typography>}
        </Box>}
        optionalBtn={<Button variant="contained" disabled={operando} onClick={() => void confirmar()}>Confirmar</Button>} />
    </Box>
  );
}
