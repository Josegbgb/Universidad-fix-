import type { ReactNode } from "react";
import { Box, Card, CardContent, Stack, Typography, useColorScheme, useTheme } from "@mui/material";
import type { CssVarsTheme, Theme } from "@mui/material/styles";
import {
  Bar, CartesianGrid, ComposedChart, LabelList, Line, Pie, PieChart, ReferenceLine,
  ResponsiveContainer, Text, Tooltip, XAxis, YAxis,
} from "recharts";

type Serie = { clave: string; nombre: string; color: string };
type Fila = { nombre: string } & Record<string, string | number | null>;

const numero = new Intl.NumberFormat("es-VE", { maximumFractionDigits: 0 });
const porcentaje = new Intl.NumberFormat("es-VE", { style: "percent", maximumFractionDigits: 0 });

// Los SVG y tooltips necesitan los colores del esquema activo de Toolpad.
export function usePaletaEstadisticas() {
  const theme = useTheme<Theme & Partial<CssVarsTheme>>();
  const { mode, systemMode } = useColorScheme();
  const esquema = (mode === "system" ? systemMode : mode) === "dark" ? "dark" : "light";
  return theme.colorSchemes?.[esquema]?.palette ?? theme.palette;
}

function TarjetaGrafico({ titulo, ayuda, sinDatos, children }: {
  titulo: string; ayuda?: string; sinDatos: boolean; children: ReactNode;
}) {
  return (
    <Card variant="outlined" sx={{ minWidth: 0, borderRadius: 2 }}>
      <CardContent>
        <Typography variant="h6" component="h3" fontWeight={700} gutterBottom>{titulo}</Typography>
        {ayuda && <Typography variant="body1" color="text.secondary">{ayuda}</Typography>}
        {sinDatos
          ? <Typography color="text.secondary" sx={{ py: 3 }}>Sin datos para esta selección.</Typography>
          : children}
      </CardContent>
    </Card>
  );
}

function MuestraColor({ color }: { color: string }) {
  return <Box component="span" aria-hidden sx={{ width: 12, height: 12, borderRadius: "3px", bgcolor: color }} />;
}

export function GraficoColumnas({
  titulo, filas, series, maximo, ayuda, linea, apilado, porMateria, umbral, unidad,
}: {
  titulo: string;
  filas: Fila[];
  series: Serie[];
  maximo?: number;
  ayuda?: string;
  linea?: Serie;
  apilado?: boolean;
  porMateria?: boolean;
  umbral?: number;
  unidad?: "%";
}) {
  const paleta = usePaletaEstadisticas();
  const colorTexto = paleta.text.primary;
  const formato = (valor: number) => unidad ? porcentaje.format(valor / 100) : numero.format(valor);
  const etiquetas = linea ? [...series, linea] : series;

  return (
    <TarjetaGrafico titulo={titulo} ayuda={ayuda} sinDatos={filas.length === 0}>
      {etiquetas.length > 1 && (
        <Stack direction="row" useFlexGap flexWrap="wrap" gap={2} sx={{ mt: 2 }}>
          {etiquetas.map(({ clave, nombre, color }) => (
            <Stack key={clave} direction="row" alignItems="center" gap={0.75}>
              {clave === linea?.clave
                ? <Box component="span" aria-hidden sx={{ width: 16, borderTop: 3, borderColor: color }} />
                : <MuestraColor color={color} />}
              <Typography>{nombre}</Typography>
            </Stack>
          ))}
        </Stack>
      )}
      {/* Los nombres largos se parten en líneas. El ancho por columna evita reducir la letra. */}
      <Box role="region" aria-label={titulo} tabIndex={0} sx={{ mt: 1, overflowX: "auto" }}>
        <Box sx={{ minWidth: Math.max(260, filas.length * (porMateria ? 146 : 88) + 62) }}>
          <ResponsiveContainer width="100%" height={porMateria ? 355 : 300}>
            <ComposedChart data={filas} margin={{ top: 35, right: 16, left: 4, bottom: 4 }} accessibilityLayer>
              <CartesianGrid stroke={paleta.divider} vertical={false} />
              <XAxis dataKey="nombre" scale="band" interval={0} tickMargin={10} height={porMateria ? 72 : 36}
                axisLine={{ stroke: paleta.divider }}
                tick={({ x, y, payload }) => (
                  <Text x={x} y={y} width={porMateria ? 138 : 88} maxLines={porMateria ? 3 : 1}
                    verticalAnchor="start" textAnchor="middle" lineHeight={19}
                    fill={colorTexto} style={{ fontSize: 15, fontWeight: 600 }}>
                    {payload.value}
                  </Text>
                )} />
              <YAxis width={52} allowDecimals={false} domain={[0, maximo ?? "auto"]} axisLine={false}
                tickLine={false} tickFormatter={formato} tick={{ fill: colorTexto, fontSize: 15 }} />
              {umbral !== undefined && (
                <ReferenceLine y={umbral} stroke={paleta.text.secondary} strokeDasharray="5 4" />
              )}
              <Tooltip cursor={{ fill: paleta.action.hover }}
                contentStyle={{ background: paleta.background.paper, borderColor: paleta.divider, color: colorTexto, fontSize: 16 }}
                itemStyle={{ color: colorTexto }}
                labelStyle={{ color: colorTexto, fontWeight: 700 }}
                labelFormatter={(nombre, elementos) => {
                  const evaluados: unknown = elementos[0]?.payload?.evaluados;
                  if (typeof evaluados !== "number") return nombre;
                  return (
                    <>
                      {nombre}
                      <br />
                      {numero.format(evaluados)} {evaluados === 1 ? "nota numérica" : "notas numéricas"}
                    </>
                  );
                }}
                formatter={(valor, _nombre, elemento) => {
                  if (typeof valor !== "number") return valor;
                  const { aprobados, evaluados } = elemento.payload ?? {};
                  if (unidad === "%" && typeof aprobados === "number" && typeof evaluados === "number") {
                    return `${formato(valor)} (${numero.format(aprobados)} de ${numero.format(evaluados)})`;
                  }
                  return formato(valor);
                }} />
              {series.map(({ clave, nombre, color }) => (
                <Bar key={clave} dataKey={clave} name={nombre} fill={color}
                  stackId={apilado ? "resultados" : undefined} maxBarSize={64}
                  radius={apilado ? 0 : [5, 5, 0, 0]} isAnimationActive={false}>
                  {series.length === 1 && !linea && (
                    <LabelList dataKey={clave} position="top" fill={colorTexto} fontSize={15} fontWeight={700}
                      formatter={(valor) => typeof valor === "number" ? formato(valor) : ""} />
                  )}
                </Bar>
              ))}
              {linea && (
                <Line type="linear" dataKey={linea.clave} name={linea.nombre} stroke={linea.color}
                  strokeWidth={3} dot={{ r: 5, fill: paleta.background.paper, strokeWidth: 2.5 }} isAnimationActive={false}>
                  <LabelList dataKey={linea.clave} position="top" offset={11} fill={colorTexto} fontSize={16} fontWeight={700} />
                </Line>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </Box>
      </Box>
    </TarjetaGrafico>
  );
}

type Categoria = { nombre: string; total: number; fill: string };

export function DistribucionEstudiantes({ titulo, categorias, dona = false }: {
  titulo: string; categorias: Categoria[]; dona?: boolean;
}) {
  const paleta = usePaletaEstadisticas();
  const total = categorias.reduce((suma, categoria) => suma + categoria.total, 0);
  return (
    <TarjetaGrafico titulo={titulo} sinDatos={total === 0}>
      <Stack direction={dona ? { xs: "column", sm: "row" } : "column"} alignItems={dona ? "center" : "stretch"} gap={2}>
        {dona && (
          <Box sx={{ width: 176, height: 176, flexShrink: 0, position: "relative" }}>
            <PieChart width={176} height={176} accessibilityLayer>
              <Pie data={categorias.filter((categoria) => categoria.total > 0)} dataKey="total" nameKey="nombre"
                innerRadius={56} outerRadius={80} startAngle={90} endAngle={-270}
                stroke={paleta.background.paper} strokeWidth={2} isAnimationActive={false} />
            </PieChart>
            <Stack sx={{ position: "absolute", inset: 0, pointerEvents: "none" }}
              alignItems="center" justifyContent="center">
              <Typography variant="h4" fontWeight={700}>{numero.format(total)}</Typography>
              <Typography variant="body2" color="text.secondary">Estudiantes</Typography>
            </Stack>
          </Box>
        )}
        <Stack component="ul" spacing={1.25} sx={{ m: 0, p: 0, listStyle: "none", width: "100%", minWidth: 0 }}>
          {categorias.map((categoria) => (
            <Box component="li" key={categoria.nombre}>
              <Stack direction="row" alignItems="center" spacing={1}>
                <MuestraColor color={categoria.fill} />
                <Typography sx={{ flex: 1 }}>{categoria.nombre}</Typography>
                <Typography fontWeight={700} sx={{ whiteSpace: "nowrap" }}>
                  {numero.format(categoria.total)} · {porcentaje.format(categoria.total / total)}
                </Typography>
              </Stack>
              {!dona && (
                <Box aria-hidden sx={{ bgcolor: "action.hover", borderRadius: 1, height: 5, mt: 0.5 }}>
                  <Box sx={{ width: `${(categoria.total / total) * 100}%`, height: "100%", bgcolor: categoria.fill, borderRadius: 1 }} />
                </Box>
              )}
            </Box>
          ))}
        </Stack>
      </Stack>
    </TarjetaGrafico>
  );
}
