import Paper from "@mui/material/Paper";
import Chip from "@mui/material/Chip";
import { useEffect, useState } from "react";
import TextField from "@mui/material/TextField";
import IconButton from "@mui/material/IconButton";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import FormControl from "@mui/material/FormControl";
import { Box, Stack, Typography } from "@mui/material";

import OutlinedInput from "@mui/material/OutlinedInput";

import { Edit, Save, Close } from "@mui/icons-material";

const estiloAsignatura = {
  height: "auto",
  minHeight: 24,
  maxWidth: "100%",
  "& .MuiChip-label": { whiteSpace: "normal", overflowWrap: "anywhere", py: 0.25 },
};

interface InfoProfesorProps {
  nombre: string;
  apellido: string;
  cedula: number | string;
  correo: string;
  telefono: string;
  direccion?: string;
  asignaturas?: { id: number; nombre: string }[];
  onSave?: (data: any) => Promise<void>;
  asignaturasDisponibles: { id: number; nombre: string }[]; // ← NUEVO
  hideAsignaturas?: boolean;
}

export function InfoProfesor({
  nombre,
  apellido,
  cedula,
  correo,
  telefono,
  direccion,
  asignaturas = [],
  onSave,
  asignaturasDisponibles = [],
  hideAsignaturas,
}: InfoProfesorProps) {
  const [editando, setEditando] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showError, setShowError] = useState(false);
  const [form, setForm] = useState({
    nombre,
    apellido,
    cedula,
    correo,
    telefono,
    direccion,
    asignaturasIds: asignaturas.map((a) => a.id),
  });

  useEffect(() => {
    setForm({
      nombre,
      apellido,
      cedula,
      correo,
      telefono: String(telefono ?? "").replace(/\D/g, ""),
      direccion,
      asignaturasIds: asignaturas.map((a) => a.id),
    });
  }, [nombre, apellido, cedula, correo, telefono, direccion, asignaturas]);

  function handleChange(field: string, value: any) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSave() {
    const errors: Record<string, string> = {};
    const telefonoLimpio = String(form.telefono ?? "").replace(/\D/g, "");

    const cedula = Number(form.cedula);
    if (
      form.cedula !== "" &&
      (isNaN(cedula) || cedula < 1000000 || cedula > 30000000)
    ) {
      errors.cedula = "El rango permitido es de 1,000,000 y 30,000,000";
    }

    const telStr = String(form.telefono ?? "");
    if (form.telefono !== "" && !/^[0-9]{11}$/.test(telStr)) {
      errors.telefono =
        "El teléfono debe tener exactamente 11 dígitos numéricos";
    }

    const correoStr = String(form.correo ?? "");
    if (form.correo !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoStr)) {
      errors.correo = "Correo electrónico inválido";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    try {
      const update = await onSave?.({
        ...form,
        telefono: telefonoLimpio, // 👈 guarda sin guión
      });
      setEditando(false);
      console.log("UPDATE:", update);
    } catch (err: any) {
      console.log("ERROR FRONT:", err);

      setErrorMsg(err?.message || "Error al actualizar");
      setShowError(true);
    }
  }

  function handleCancel() {
    setForm({
      nombre,
      apellido,
      cedula,
      correo,
      telefono,
      direccion,
      asignaturasIds: asignaturas.map((a) => a.id),
    });
    setEditando(false);
    setShowError(false);
    setErrorMsg("");
    setFieldErrors({});
  }

  return (
    <Paper
      variant="outlined"
      sx={{
        width: "100%",
        padding: 3,
        borderRadius: 3,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 20,
        }}
      >
        <h3 style={{ margin: 0 }}>Información del profesor</h3>

        <div>
          {!editando ? (
            <IconButton size="small" onClick={() => setEditando(true)}>
              <Edit fontSize="small" />
            </IconButton>
          ) : (
            <>
              <IconButton size="small" color="success" onClick={handleSave}>
                <Save fontSize="small" />
              </IconButton>

              <IconButton size="small" color="error" onClick={handleCancel}>
                <Close fontSize="small" />
              </IconButton>
            </>
          )}
        </div>
      </div>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))",
          gap: 2.5,
        }}
      >
        <CampoEditable
          label="Nombre"
          value={form.nombre}
          editando={editando}
          onChange={(v) => handleChange("nombre", v)}
          error={fieldErrors.nombre}
        />

        <CampoEditable
          label="Apellido"
          value={form.apellido}
          editando={editando}
          onChange={(v) => handleChange("apellido", v)}
          error={fieldErrors.apellido}
        />

        <CampoEditable
          label="Cédula"
          value={form.cedula}
          editando={editando}
          onChange={(v) => handleChange("cedula", v)}
          error={fieldErrors.cedula}
        />

        <CampoEditable
          label="Correo"
          value={form.correo}
          editando={editando}
          onChange={(v) => handleChange("correo", v)}
          error={fieldErrors.correo}
        />

        <CampoEditable
          label="Teléfono"
          value={form.telefono}
          editando={editando}
          onChange={(v) => handleChange("telefono", v)}
          error={fieldErrors.telefono}
        />

        {direccion && (
          <CampoEditable
            label="Dirección"
            value={form.direccion}
            editando={editando}
            onChange={(v) => handleChange("direccion", v)}
            error={fieldErrors.direccion}
          />
        )}
      </Box>

      {/* Las asignaturas ocupan una fila completa y se ajustan al ancho de la ficha. */}
      {!hideAsignaturas && (
        <Box
          component="section"
          aria-labelledby="profesor-asignaturas-habilitadas"
          sx={{ mt: 2.5, pt: 2, borderTop: 1, borderColor: "divider", minWidth: 0 }}
        >
          <Typography id="profesor-asignaturas-habilitadas" variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Asignaturas que puede impartir
          </Typography>

          {!editando ? (
            <Stack direction="row" flexWrap="wrap" gap={1}>
              {asignaturas.length === 0 ? (
                <Typography variant="body2" color="text.secondary">Sin asignaturas registradas</Typography>
              ) : (
                asignaturas.map((a) => (
                  <Chip key={a.id} label={a.nombre} size="small" variant="outlined" sx={estiloAsignatura} />
                ))
              )}
            </Stack>
          ) : (
            <FormControl fullWidth size="small">
              <Select
                labelId="profesor-asignaturas-habilitadas"
                multiple
                value={form.asignaturasIds ?? []}
                onChange={(e) => handleChange("asignaturasIds", e.target.value as number[])}
                input={<OutlinedInput />}
                renderValue={(selected) => (
                  <Stack direction="row" flexWrap="wrap" gap={0.5}>
                    {(selected as number[]).map((id) => {
                      const materia = asignaturasDisponibles.find((a) => a.id === id);
                      return <Chip key={id} label={materia?.nombre ?? id} size="small" sx={estiloAsignatura} />;
                    })}
                  </Stack>
                )}
              >
                {asignaturasDisponibles.map((a) => (
                  <MenuItem key={a.id} value={a.id}>{a.nombre}</MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
        </Box>
      )}

      {showError && (
        <>
          <br />
          <div style={{ marginTop: 10, color: "red" }}>
            {errorMsg || "Ocurrió un error"}
          </div>
        </>
      )}
    </Paper>
  );
}

function CampoEditable({
  label,
  value,
  editando,
  onChange,
  error,
}: {
  label: string;
  value: any;
  editando: boolean;
  onChange?: (value: any) => void;
  error?: string;
}) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <div
        style={{
          fontSize: 13,
          opacity: 0.7,
          marginBottom: 6, // 👈 antes 4
        }}
      >
        {label}
      </div>

      {!editando ? (
        <Typography sx={{ fontSize: 15, fontWeight: 500, overflowWrap: "anywhere" }}>{value}</Typography>
      ) : (
        <TextField
          size="small"
          value={value ?? ""}
          onChange={(e) => onChange?.(e.target.value)}
          fullWidth
          error={!!error}
          helperText={error}
        />
      )}
    </Box>
  );
}
