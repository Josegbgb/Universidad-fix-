import { Navigate, Outlet } from "react-router-dom";
import { useEffect, useState } from "react";
import { Alert, Box, Button, CircularProgress } from "@mui/material";
import { fetchWithAuth } from "@/api/apiClient";
import { limpiarSesionLocal } from "@/api/installAuthFetch";

interface ProtectedRouteProps {
  allowedRoles: string[];
}

export default function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const token = localStorage.getItem("token");
  const userRole = localStorage.getItem("role");
  const rolPermitido = allowedRoles.includes(userRole || "");
  const [verificacion, setVerificacion] = useState<{ token: string; estado: "valida" | "rechazada" | "sinConexion" }>();
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (!token || !rolPermitido) return;
    const consulta = new AbortController();
    async function verificar(tokenActual: string) {
      try {
        const res = await fetchWithAuth("http://localhost:1234/api/users/me", { signal: consulta.signal });
        if (consulta.signal.aborted) return;
        if (res.status === 401) {
          limpiarSesionLocal(tokenActual);
          setVerificacion({ token: tokenActual, estado: "rechazada" });
        } else {
          setVerificacion({ token: tokenActual, estado: res.ok ? "valida" : "sinConexion" });
        }
      } catch {
        if (!consulta.signal.aborted) setVerificacion({ token: tokenActual, estado: "sinConexion" });
      }
    }
    void verificar(token);
    return () => consulta.abort();
  }, [intento, rolPermitido, token]);

  if (!token) return <Navigate to="/" replace />;
  if (!rolPermitido) return <Navigate to="/unauthorized" replace />;
  if (verificacion?.token !== token) {
    return <Box sx={{ display: "grid", placeItems: "center", minHeight: "50dvh" }}>
      <CircularProgress aria-label="Comprobando sesión" />
    </Box>;
  }
  if (verificacion.estado === "rechazada") return <Navigate to="/" replace />;
  if (verificacion.estado === "sinConexion") {
    return <Alert severity="warning" sx={{ m: 2 }}
      action={<Button onClick={() => { setVerificacion(undefined); setIntento(intento + 1); }}>Reintentar</Button>}>
      No se pudo comprobar la sesión con el servidor.
    </Alert>;
  }

  return <Outlet />;
}
