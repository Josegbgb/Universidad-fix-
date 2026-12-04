const BACKEND_ORIGINS = ["http://localhost:1234", "http://127.0.0.1:1234"];

let installed = false;

export function limpiarSesionLocal(token: string) {
  if (localStorage.getItem("token") !== token) return;
  for (const clave of ["token", "role", "email", "user"]) localStorage.removeItem(clave);
}

export function installAuthFetch() {
  if (installed || typeof window === "undefined") return;

  const nativeFetch = window.fetch.bind(window);
  installed = true;

  window.fetch = (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    const token = localStorage.getItem("token");
    const isBackendRequest = BACKEND_ORIGINS.some((origin) =>
      url === origin || url.startsWith(origin + "/"),
    );

    if (!token || !isBackendRequest) {
      return nativeFetch(input, init);
    }

    const baseHeaders = input instanceof Request ? input.headers : undefined;
    const headers = new Headers(init.headers ?? baseHeaders);
    // Cambio: agrega JWT a fetch existentes sin alterar sus contratos.
    if (!headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    return nativeFetch(input, { ...init, headers }).then(async (res) => {
      if (res.status === 401 && localStorage.getItem("token") === token) {
        // Una cuenta que egresa con una sesión abierta vuelve al inicio al hacer su próxima consulta.
        const datos = await res.clone().json().catch(() => null);
        if (datos?.code === "CUENTA_SIN_ACCESO" && localStorage.getItem("token") === token) {
          limpiarSesionLocal(token);
          window.location.replace("/");
        }
      }
      return res;
    });
  };
}
