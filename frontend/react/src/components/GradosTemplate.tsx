import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Typography,
} from "@mui/material";
import { OptionsModal } from "./ui/BasicModal";
import {
  aplicarPlanEstudio,
  desactivarPlanEstudio,
  obtenerPlanesEstudio,
  type PlanEstudio,
} from "@/api/planesEstudio";

const ANIOS = [1, 2, 3, 4, 5];

export default function TemplateGrados() {
  const [selectedCard, setSelectedCard] = useState<number | null>(null);

    const [planes, setPlanes] = useState<PlanEstudio[]>([]);
  const [planSeleccionado, setPlanSeleccionado] = useState<PlanEstudio | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  async function cargarPlanes() {
    try {
      setPlanes(await obtenerPlanesEstudio());
    } catch (err) {
      setError(err instanceof Error ? err.message : "ERROR_PLANES");
    }
  }

  useEffect(() => {
    cargarPlanes();
  }, []);

  async function aplicarPlan() {
    if (!planSeleccionado) return;
    setLoading(true);
    setError("");
    setMensaje("");
    try {
      await aplicarPlanEstudio(planSeleccionado.id);
      setMensaje(
        `Plan ${planSeleccionado.codigo} aplicado a todos los años y habilitado.`,
      );
      setPlanSeleccionado(null);
      await cargarPlanes();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ERROR_APLICAR_PLAN");
    } finally {
      setLoading(false);
    }
  }

  async function volverFormatoLibre() {
    setLoading(true);
    setError("");
    setMensaje("");
    try {
      await desactivarPlanEstudio();
      setMensaje("Formato libre activo. Las planillas quedan deshabilitadas.");
      await cargarPlanes();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ERROR_FORMATO_LIBRE");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <Typography variant="h5" sx={{ mb: 3, fontWeight: "bold" }}>
        Plantilla de grados y asignaturas
      </Typography>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
          gap: 2.5,
        }}
      >
        {ANIOS.map((anio, index) => (
          <Link key={anio} to={`${anio}`} style={{ textDecoration: "none" }}>
            <Card
              sx={{
                height: "100%",
                borderRadius: 2.5,
                border: "1px solid",
                borderColor:
                  selectedCard === index ? "primary.main" : "divider",
                transition: "all 0.25s ease",

                "&:hover": {
                  transform: "translateY(-4px)",
                  boxShadow: 4,
                  borderColor: "primary.main",
                },
              }}
            >
              <CardActionArea
                onClick={() => setSelectedCard(index)}
                sx={{ height: "100%" }}
              >
                <CardContent
                  sx={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 1.2,
                    py: 3,
                  }}
                >
                  {/* NÚMERO GRANDE */}
                  <Typography
                    variant="h2"
                    fontWeight="bold"
                    color="primary"
                    lineHeight={1}
                  >
                    {anio}
                  </Typography>

                  <Typography
                    variant="caption"
                    sx={{ opacity: 0.6, letterSpacing: 1 }}
                  >
                    AÑO
                  </Typography>

                  {/* SECCIÓN VISUAL (tipo botón como en grados) */}
                  <Box
                    sx={{
                      mt: 1,
                      width: "100%",
                      bgcolor: "primary.main",
                      color: "white",
                      borderRadius: 2,
                      py: 0.8,
                      textAlign: "center",
                      fontWeight: "bold",
                      fontSize: "14px",
                      boxShadow: 2,
                    }}
                  >
                    Ver asignaturas
                  </Box>
                </CardContent>
              </CardActionArea>
            </Card>
          </Link>
        ))}
      </Box>

      {/* Planes de estudio por código */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          flexWrap: "wrap",
          mt: 6,
          mb: 3,
        }}
      >
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="h5" sx={{ fontWeight: "bold" }}>
            Planes de estudio
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Al seleccionar uno se cargan sus asignaturas en todos los años y se
            habilitan las planillas oficiales.
          </Typography>
        </Box>
        {planes.some((plan) => plan.activo === 1) && (
          <Button
            variant="outlined"
            color="warning"
            disabled={loading}
            onClick={volverFormatoLibre}
          >
            Volver a formato libre
          </Button>
        )}
      </Box>

      {mensaje && (
        <Typography color="success.main" sx={{ mb: 2 }}>
          {mensaje}
        </Typography>
      )}
      {error && (
        <Typography color="error" sx={{ mb: 2 }}>
          {error}
        </Typography>
      )}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
          gap: 2.5,
        }}
      >
        {planes.map((plan) => (
          <Card
            key={plan.id}
            sx={{
              height: "100%",
              borderRadius: 2.5,
              border: "1px solid",
              borderColor: plan.activo === 1 ? "primary.main" : "divider",
              transition: "all 0.25s ease",
              "&:hover": {
                transform: "translateY(-4px)",
                boxShadow: 4,
                borderColor: "primary.main",
              },
            }}
          >
            <CardActionArea
              onClick={() => setPlanSeleccionado(plan)}
              sx={{ height: "100%" }}
            >
              <CardContent
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 1.2,
                  py: 3,
                }}
              >
                <Typography
                  variant="h3"
                  fontWeight="bold"
                  color="primary"
                  lineHeight={1}
                >
                  {plan.codigo}
                </Typography>

                <Typography
                  variant="caption"
                  sx={{ opacity: 0.6, letterSpacing: 1 }}
                >
                  CÓDIGO
                </Typography>

                <Box
                  sx={{
                    mt: 1,
                    width: "100%",
                    bgcolor: "primary.main",
                    color: "white",
                    borderRadius: 2,
                    py: 0.8,
                    textAlign: "center",
                    fontWeight: "bold",
                    fontSize: "14px",
                    boxShadow: 2,
                  }}
                >
                  {plan.nombre}
                </Box>

                {plan.activo === 1 && (
                  <Chip size="small" color="success" label="Habilitado" />
                )}
              </CardContent>
            </CardActionArea>
          </Card>
        ))}
      </Box>

      <OptionsModal
        open={planSeleccionado !== null}
        onClose={() => setPlanSeleccionado(null)}
        title={`Plan ${planSeleccionado?.codigo ?? ""} - ${planSeleccionado?.nombre ?? ""}`}
        content={
          <div style={{ padding: 10 }}>
            <p>
              Se cargarán estas asignaturas en la plantilla de los años 1 al 5 y
              se agregarán a los grados existentes las que les falten. No se
              quita ninguna asignatura que ya tengan.
            </p>
            <ul style={{ marginTop: 12 }}>
              {planSeleccionado?.asignaturas.map((asignatura) => (
                <li key={asignatura.id_asignatura}>
                  <strong>{asignatura.abreviatura}</strong> - {asignatura.nombre}
                </li>
              ))}
            </ul>
          </div>
        }
        optionalBtn={
          <Button variant="contained" disabled={loading} onClick={aplicarPlan}>
            {loading ? "Aplicando..." : "Aplicar plan"}
          </Button>
        }
      />
    </section>
  );
}
