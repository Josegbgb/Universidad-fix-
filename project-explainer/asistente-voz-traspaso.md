# Traspaso del asistente de navegación y dictado por voz

**Estado al 28 de noviembre de 2026**. La iniciativa queda en pausa mientras se atienden otros puntos del sistema. En la laptop quedó listo Ollama con dos modelos y hay resultados comparables para navegación y borradores de Profesor. La conexión con React, la transcripción por micrófono y las acciones sobre la interfaz quedan pendientes.

En un chat nuevo con acceso al repositorio, pega el bloque de la sección siguiente. Si el chat no tiene acceso al repositorio, adjunta este archivo junto con el prompt.

## Prompt para retomar en otro chat

```text
Quiero retomar el asistente de navegación y dictado por voz de mi sistema escolar Universidad. Lee project-explainer/asistente-voz-traspaso.md y revisa el estado actual del repositorio antes de empezar. El proyecto usa React, TypeScript, MUI y React Router en el frontend y Node.js, Express, SQLite y Zod en el backend. La prioridad es una experiencia pulida en español venezolano, con voz y opción de escribir.

Quiero un solo asistente que me lleve por las pantallas y prepare formularios visibles. Debo poder decir «Ve a Profesores, busca a José González, edítalo, ponle de nombre Miguel, agrega Idiomas y quita Matemáticas» en un solo turno. Quiero ver cómo abre Profesores, busca, abre la ficha correcta, entra a editar y marca los cambios. Si hay dos coincidencias, muéstramelas para que yo elija. También quiero poder abrir el alta, dictar los campos en una frase, corregir el borrador hablando o escribiendo, y deshacer. Si un campo no se dictó, déjalo vacío en el alta o conserva su valor en la edición. Yo pulso Guardar.

Empieza por el menú administrativo y el flujo de Profesores. Usa rutas y acciones permitidas según la sesión y la pantalla actual. Interpreta directamente los comandos claros como «abre Revisión». Usa Ollama para frases libres y limita las herramientas al paso actual. El modelo propone acciones tipadas, la aplicación resuelve las personas y materias contra los datos reales, y React ejecuta los pasos visuales sobre sus componentes. Reutiliza los formularios y sus validaciones. Aplica las correcciones precisas de caracteres y dígitos mediante código, mostrando el resultado para revisión. Toda adición, eliminación o edición propuesta queda como borrador hasta el guardado manual.

Ya probamos qwen3:0.6b y qwen3.5:0.8b-q8_0 en esta laptop. El primero sirve como respaldo rápido para navegación. El segundo es un candidato de evaluación para instrucciones más complejas, porque todavía inventó campos e invirtió agregar y quitar en una prueba tipada. No tomes una salida válida de Zod como prueba de que el modelo entendió la orden. Repite las pruebas con datos ficticios y comprueba que el borrador contiene exactamente los cambios solicitados. Incluye órdenes compuestas, nombres y cédulas difíciles, flujo de guardado manual, nombres ambiguos y errores del servicio local.

Ollama ya está en http://127.0.0.1:11434 y debe conservar su enlace local. Comprueba que sigue disponible y usa una configuración de servidor que pueda alternar entre Ollama en la laptop y en una PC remota por red privada cuando ese acceso esté listo. Empieza con la laptop. Deja Gemini para preguntas informativas separadas de la ejecución de acciones. Durante las pruebas usa datos ficticios.

Respeta los cambios locales y los flujos académicos existentes. Reutiliza las rutas y validaciones verificadas en la base de conocimiento. Primero confirma el mapa actual de rutas, permisos y formularios. Después integra una fase por vez y verifica en el navegador la navegación, el borrador visible, la corrección, las validaciones y el guardado manual. Las medidas de Ollama que figuran en la base corresponden a texto; mide también la transcripción y el tiempo total en la laptop antes de considerar terminado el flujo por voz.
```

## Alcance y estado del sistema

- **Producto**. Sistema escolar de la institución Gran Mariscal Antonio José de Sucre. El asistente debe servir para moverse por el sistema existente y completar trabajo administrativo de manera visible. Usa español venezolano y micrófono, con entrada escrita como alternativa. La cámara queda fuera de este flujo.
- **Primer incremento**. Menú administrativo completo y recorrido de Profesores con búsqueda, ficha, alta, edición y cambios en las asignaturas que el profesor puede impartir. Las pantallas y flujos por voz de docentes y estudiantes se pueden incorporar después con los permisos correspondientes.
- **Ejemplos de navegación relacionada**. Inicio en Estadísticas, Grados, sábana de notas, Revisión y Materias Pendientes. El tablero ya tiene historial, filtros y seguimiento académico. El asistente debe usar esas superficies y dejar sus cálculos y funciones académicas existentes a cargo de la app.
- **Trabajo realizado en esta iniciativa**. Instalación local, revisión de rutas y validaciones, ensayos de herramientas con texto ficticio, comparación de modelos y propuesta de arquitectura. La integración de voz y la ejecución visible en la interfaz son trabajo pendiente.
- **Estado de Git durante el traspaso**. `main` y `origin/main` apuntaban a `57a67b7`. Había cambios locales previos de Estadísticas y la sábana, además de archivos nuevos de ese módulo. Antes de retomar, revisar `git status --short --branch` y preservar esos cambios.

## Ollama instalado en la laptop

Laptop con Windows 10 Pro, Intel Core i5-1145G7 de 4 núcleos y 8 hilos, 8 GB de RAM instalados y unos 7,4 GiB utilizables, SSD de 256 GB y sin GPU dedicada. Las pruebas se ejecutaron en CPU. En la primera inspección había alrededor de 1,38 GiB de RAM disponible, así que conviene medir con el navegador y el backend escolar abiertos antes de incorporar la transcripción simultánea.

Ollama **0.40.19** se instaló para el usuario actual con el instalador oficial firmado de Ollama. `winget` estaba presente, pero Windows devolvió un error de acceso a su ejecutable. La descarga del instalador se reanudó tras una interrupción y se verificó la firma antes de instalar. La opción **Local** funciona sin iniciar sesión. La CLI quedó en `%LOCALAPPDATA%\Programs\Ollama\ollama.exe` y el ejecutable de la aplicación es `ollama app.exe`. [Instalación oficial en Windows](https://docs.ollama.com/windows)

| Modelo instalado | Tamaño aproximado | Uso previsto |
| --- | ---: | --- |
| `qwen3:0.6b` | 523 MB | Respaldo rápido de navegación y candidatos a acciones simples |
| `qwen3.5:0.8b-q8_0` | 1,02 GB | Pruebas de interpretación de instrucciones complejas |

En la verificación ambos aparecían en `ollama list` y `ollama ps` no mostraba ningún modelo cargado. `llama3.2:1b-instruct-q4_K_M` se retiró tras el comparativo inicial. Qwen 3.5 se retiró entonces y se volvió a descargar para las pruebas del formulario.

| Variable de entorno de usuario | Valor | Efecto |
| --- | --- | --- |
| `OLLAMA_MAX_LOADED_MODELS` | `1` | Mantiene un solo modelo cargado a la vez |
| `OLLAMA_NUM_PARALLEL` | `1` | Atiende una solicitud a la vez por modelo |
| `OLLAMA_KEEP_ALIVE` | `10m` | Mantiene el modelo en memoria unos diez minutos tras el último uso, salvo valor distinto en la solicitud |
| `OLLAMA_HOST` | Sin definir | Conserva el enlace predeterminado a `127.0.0.1:11434` |

Se verificaron las tres variables activas y una retención de unos 600 segundos en la API después de que el usuario cerró y reabrió Ollama. El acceso directo `Ollama.lnk` está en la carpeta de inicio del usuario de Windows. Eso corresponde al inicio de sesión. Se comprobó la entrada y el reinicio de Ollama. Queda pendiente observar un reinicio completo de Windows. [Configuración de Ollama](https://docs.ollama.com/faq)

Comprobación rápida en una terminal nueva de PowerShell.

```powershell
ollama --version
ollama list
ollama ps
Invoke-RestMethod 'http://localhost:11434/api/version'
Get-NetTCPConnection -LocalPort 11434 -State Listen
```

Si se cambian variables de usuario, salir por **Quit Ollama** en el área de notificación y volver a abrir desde Inicio. La opción equivalente para abrirlo desde PowerShell, una vez cerrado, es `& "$env:LOCALAPPDATA\Programs\Ollama\ollama app.exe" --hide --fast-startup`.

## Resultados de navegación con herramientas

Las pruebas usaron `POST /api/chat`, `tools`, texto ficticio y una herramienta por comando. Se evaluó el nombre de la función y la igualdad exacta de argumentos y tipos. La primera llamada incluye carga del modelo y respuesta. La mediana de las llamadas siguientes mide el caso con el modelo cargado. La RAM pico es la suma aproximada de memoria residente de Ollama y sus procesos, incluida la app de Windows. Los números no incluyen transcripción ni navegación real en React. El backend escolar estaba apagado en el comparativo inicial.

| Modelo y prueba | Función correcta | Función y argumentos exactos | Primera llamada | Mediana ya cargado | RAM pico |
| --- | ---: | ---: | ---: | ---: | ---: |
| `qwen3:0.6b`, inicial | 6/7 | 6/7 | 6,09 s | 1,27 s | 1.104 MiB |
| `llama3.2:1b-instruct-q4_K_M` | 6/7 | 1/7 | 8,68 s | 1,98 s | 1.448 MiB |
| `qwen3.5:0.8b-q8_0` | 7/7 | 7/7 | 16,56 s | 7,10 s | 1.460 MiB |
| `qwen3:0.6b`, descripción ajustada de `ir_inicio` | 7/7 | 7/7 | 4,93 s | 1,19 s | 942 MiB |

- **Herramientas probadas**. `abrir_sabana(anio, seccion)`, `abrir_pendientes(anio)`, `buscar_estudiante(texto)` e `ir_inicio()`. En `ir_inicio` funcionó aclarar en la descripción «No recibe parámetros. Usa argumentos {}».
- **Comandos de referencia**. «abre la sábana de 2A», «muéstrame segundo año sección A», «quiero ver los pendientes de tercer año», «busca a la estudiante María González», «llévame al inicio», «ábreme las notas de quinto B» y «ábreme la sábana de segundo año sección A». Se repitió el primer comando con el modelo cargado para medir también la misma entrada.
- **Prueba adicional de menú**. Qwen 3 de 0,6B acertó 5 de 6 con una herramienta genérica de módulo. «Quiero entrar a Revisión» devolvió Materias Pendientes. Los nombres exactos y los alias inequívocos del menú deben resolverse en código.
- **Implicación**. El modelo pequeño es un respaldo razonable para frases libres de navegación. La app reconoce primero destinos claros. Conserva la diferencia entre pasos de navegación, filtros y acciones sobre un formulario.

[Herramientas en la API de Ollama](https://docs.ollama.com/capabilities/tool-calling)

## Resultados de dictado y edición de Profesores

La primera prueba del modelo pequeño obtuvo **9/11 en acción y 7/11 en datos exactos**. Interpretó la frase de José González, Miguel, Idiomas y Matemáticas en esa prueba. Con otra redacción propuso dar de alta un profesor en lugar de editarlo. Frente a dos coincidencias volvió a proponer un alta. Dejó una cédula dictada en palabras y agregó un dígito al intentar corregir el último. Con una herramienta específica para devolver posición y dígito y aplicar el reemplazo en código, las dos pruebas guiadas de dígitos resultaron correctas.

La prueba más exigente usó 14 instrucciones, los seis campos del alta, los validadores Zod reales y reglas del formulario replicadas en el entorno de pruebas. Se usaron profesores y un catálogo ficticios. Las asignaturas de prueba se resolvieron a IDs enteros. Ninguna propuesta realizó una escritura en SQLite.

| Modelo | Acción correcta | Acción y datos exactos | Primera llamada | Mediana ya cargado |
| --- | ---: | ---: | ---: | ---: |
| `qwen3:0.6b` | 7/14 | 3/14 | 10,56 s | 1,96 s |
| `qwen3.5:0.8b-q8_0` | 10/14 | 5/14 | 21,99 s | 5,78 s |

- **Alta completa**. Qwen 3.5 separó nombre, apellido, cédula, correo, teléfono y dirección correctamente en el caso rotulado. Zod aceptó los tipos y formateó el teléfono. En dos altas parciales inventó datos de contacto.
- **Números**. Qwen 3.5 convirtió la cédula en palabras al entero correcto en un caso, pero agregó otros datos y mezcló el nombre y apellido. El borrador debe exigir que cada valor provenga de la instrucción. El código puede aplicar reemplazos de un solo dígito y comprobar el rango.
- **Ortografía**. Los dos modelos mostraron fallos cuando la transcripción incluía `Jose` o `Gonzales` y la instrucción pedía cambiar una letra o poner tilde. Qwen 3.5 devolvió `Gonzalesz` en una prueba. Cuando se le pidió devolver la vocal por tildar y el código aplicó el cambio, produjo `José` correctamente. Otra prueba guiada de letra final devolvió nombres completos donde el contrato exigía letras individuales y fue rechazada.
- **Edición guiada**. Con una herramienta de edición específica, Qwen 3.5 recuperó los cambios de Miguel, Idiomas y Matemáticas y repitió González sin que se pidiera cambiarlo. Acertó otra frase sobre Lucía Ramírez y en una tercera invirtió agregar y quitar dos materias. La salida invertida tenía tipos válidos. Validar el esquema y verificar la correspondencia de cada cambio con la orden son controles distintos.
- **Guardado por voz**. Ante «Guarda los cambios», Qwen 3.5 inventó una llamada de alta que fue rechazada en la prueba. El orquestador de la aplicación debe interceptar ese comando y llevar la atención al botón Guardar. La única acción que persiste es el guardado manual del formulario.
- **Decisión de modelos**. Mantener `qwen3:0.6b` como respaldo de navegación y usar `qwen3.5:0.8b-q8_0` para seguir evaluando borradores acotados. Antes de habilitar órdenes libres complejas, comparar modelos con la misma prueba y contar omisiones, valores inventados, personas equivocadas y cambios invertidos. El indicador principal es que el borrador contenga todos y solo los cambios pedidos.

## Rutas y contratos existentes

| Superficie | Referencia y comportamiento |
| --- | --- |
| Router y roles | [App.tsx](../frontend/react/src/App.tsx), [ProtectedRoute.tsx](../frontend/react/src/routes/ProtectedRoute.tsx) y [dashboard.tsx](../frontend/react/src/components/dashboard.tsx). El primer alcance es `admin`. El inicio redirige a `/admin/dashboard/estadisticas`. |
| Menú admin | Bajo `/admin/dashboard/` figuran `estadisticas`, `grados`, `profesores`, `asignaturas`, `administradores`, `usuarios`, `reportes`, `revision`, `pendientes`, `egresados`, `papelera` y `usuario`. `logout` cierra sesión y conviene tratarlo como acción explícita del usuario. |
| Lista y alta de profesores | [ListasPages.tsx](../frontend/react/src/components/ListasPages.tsx) usa el modal existente de alta y [FormularioModal.tsx](../frontend/react/src/components/FormularioModal.tsx) con modo `profesor`. La ficha abre en `/admin/dashboard/profesores/profesores?id_profesor=<id>`. |
| Ficha y edición | [Profesor.tsx](../frontend/react/src/components/Profesor.tsx), [InfoProfesor.tsx](../frontend/react/src/components/ui/InfoProfesor.tsx) y [api/profesores.ts](../frontend/react/src/api/profesores.ts). La ficha obtiene el profesor por ID y el editor mantiene el estado del formulario y `asignaturasIds`. |
| Sábana | [Grado.tsx](../frontend/react/src/components/Grado.tsx). La ruta es `/admin/dashboard/grados/grado?anio=<anio>&seccion=<seccion>&id=<id>`. La vista `notas` es estado interno de Grado y abre la sábana a pantalla completa. La navegación por sí sola llega a la vista de estudiantes. |
| Backend | [backend/index.js](../backend/index.js) registra Express y el middleware administrativo. El puerto predeterminado es `1234`. [profesoresController.js](../backend/controller/profesoresController.js) aplica Zod y comprueba restricciones de duplicados. `GET /profesores` admite filtros de nombre y apellido. `GET /profesores/byid/<id>` permite obtener la ficha resuelta. |

**Alta y edición**. [profesorSchema.js](../backend/schemas/profesorSchema.js) exporta `validarProfesor` y `validarParcialProfesor`. El alta requiere nombre, apellido, cédula, correo, teléfono y dirección. La edición parcial acepta campos existentes con los mismos tipos. Los esquemas son estrictos. Los datos del asistente deben tener la validación de borrador, y el guardado manual sigue usando la validación íntegra que corresponda.

| Campo | Contrato que debe respetar el borrador y el guardado |
| --- | --- |
| Nombre y apellido | Texto editable. Conservar caracteres y tildes salvo corrección explícita. Mantener el nombre y el apellido en campos separados. |
| Cédula | Entero en el payload del backend. El formulario exige de `1000000` a `30000000`. Zod actualmente permite hasta `31000000`. Respetar por ahora el límite visible del formulario sin cambiar el esquema. |
| Teléfono | Texto de 11 dígitos en el formulario. Mantener el cero inicial. Zod normaliza al formato `0412-1234567`. |
| Correo | Texto con formato de correo según la validación de React. El esquema de backend declara texto, así que aplicar también la validación visible del formulario. |
| Dirección | Texto recortado por Zod, de 5 a 150 caracteres. |
| Asignaturas que puede impartir | El editor usa `asignaturasIds: number[]` y la petición envía `{ asignaturas: number[] }` al endpoint de `asignatura_profesor_template`. Resolver nombres contra el catálogo. Partir de la selección actual y aplicar altas y bajas del borrador. |

Las asignaturas **que puede impartir** son distintas de las asignaturas **asignadas a un año y sección**. Estas últimas usan relaciones de grado y rutas separadas. El ejemplo «agrega Idiomas y quita Matemáticas» se refiere al multiselect de capacidades cuando el usuario lo indica. Si queda ambiguo, pedir que elija el alcance. El guardado actual de la ficha puede enviar primero el `PATCH` de datos personales y después el `PUT` de capacidades. Si el nuevo flujo requiere guardado conjunto garantizado, revisar esa secuencia y su manejo de fallos antes de ofrecer esa garantía. [API de Profesores](../frontend/react/src/api/profesores.ts) · [Controlador de capacidades](../backend/controller/asignaturaProfesorTemplateController.js)

## Experiencia y arquitectura propuestas

1. **Captura y transcripción**. Micrófono a demanda en el asistente y entrada de texto. Mostrar lo transcrito. Ollama recibe texto. Evaluar `whisper.cpp` en CPU para el dictado local y medir latencia y RAM con navegador y backend abiertos. A la fecha no se probó el reconocimiento de voz de punta a punta. [Whisper.cpp](https://github.com/ggml-org/whisper.cpp)
2. **Intención y herramientas**. Usar un listado de destinos gestionado por React para nombres del menú y alias claros. Para frases libres, Express consulta Ollama. Exponer solo acciones pertinentes a la pantalla, el rol y el paso actual. Los nombres de herramientas usados en las pruebas son un contrato de prueba y pueden adaptarse al diseño final.
3. **Resolución contra datos reales**. Usar las consultas existentes en Express. Los IDs del profesor, grado y materias salen de la app y SQLite. Si la búsqueda devuelve una sola ficha válida, abrirla. Con varias coincidencias, mostrar las opciones y continuar al elegir. Con cero coincidencias o una materia desconocida, dejar el borrador sin aplicar ese cambio y mostrar el problema.
4. **Ejecución visible en React**. Usar el router, el estado de los formularios y callbacks de los componentes. Retener el plan de la frase mientras cambia la ruta. Esperar a que se cargue la ficha y abra el editor antes de llenar campos. Mostrar eventos reales como «Buscando profesor», «Abriendo ficha» y «Cambios preparados». Al final, mostrar valores anteriores y nuevos y altas y bajas por separado.
5. **Correcciones y guardado**. Para «cambia la última s por z» o «reemplaza el último dígito por siete», aplicar la operación comprobable al valor actual en código. Para «José con tilde en la e» o «González con dos z», mostrar la escritura obtenida y facilitar editar o deletrear. Una regla de tilde puede actuar si identifica una sola vocal de destino. Mostrar **Deshacer** y **Cancelar** mientras el borrador esté abierto. **Guardar** se hace con el control manual habitual y vuelve a validar los datos.
6. **Comandos compuestos**. Un solo turno puede producir una secuencia ordenada. Distinguir los nombres de búsqueda de los valores nuevos y comprobar los verbos de agregar y quitar antes de preparar cada cambio. Algunas validaciones son semánticas. Un nombre inventado sigue siendo un texto válido en Zod y una lista invertida sigue siendo un array válido.

El flujo de referencia es **Profesores → búsqueda visible → ficha → Editar → borrador resaltado → Guardar manual**. Para el alta, el equivalente es **Profesores → Agregar profesor → campos dictados → revisión manual → Guardar**. El borrador puede recibir otra frase, como «corrige el apellido a Rodríguez», sin repetir la búsqueda mientras conserve la ficha seleccionada.

## Ollama remoto y asistente informativo

Hay una PC de casa propuesta como servidor, con **16 GB de RAM, Intel Core i7 de sexta generación y Radeon R5 340**. La PC y la laptop estarán en ciudades distintas. Se evaluó la arquitectura, y sigue pendiente configurar y medir el servidor real. Tener más RAM da margen para modelos mayores. La velocidad en CPU de esa PC y la aceleración con la Radeon requieren una prueba en ese equipo. [Compatibilidad de hardware de Ollama](https://docs.ollama.com/gpu)

- **Opción remota**. Mantener Ollama en loopback también en casa. Usar una red privada como Tailscale Serve con acceso restringido a la laptop o un proxy privado equivalente. Conservar el puerto 11434 fuera de internet y usar el endpoint privado solo desde Express. La disponibilidad depende de que la PC esté encendida, conectada y con Ollama operativo. [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) · [Autenticación de Ollama](https://docs.ollama.com/api/authentication)
- **Cambio local o remoto**. Proponer dos URLs y nombres de modelo configurables en Express, con orden principal y respaldo. La laptop mantiene `http://127.0.0.1:11434` como respaldo. Un fallo de conexión, servicio o tiempo de espera puede probar el otro proveedor. Si hay ambigüedad sobre la persona o el cambio, la interfaz pide aclaración. React ejecuta una sola propuesta validada por solicitud. Esta configuración dentro del proyecto está pendiente.
- **Gemini**. Reservar la evaluación para preguntas frecuentes, horarios, trámites, reglamento y ayuda con fuentes del colegio. Puede devolver una respuesta informativa y un enlace permitido a la pantalla. Las pruebas previstas usarán datos ficticios. El nivel gratis está sujeto a cuotas y a sus reglas de uso de datos. Google también restringe aplicaciones dirigidas a menores o que probablemente usen menores. Para el personal adulto, revisar las condiciones al implementar una interfaz separada. Para el portal estudiantil, plantear asistencia local o preguntas frecuentes sin IA externa. [Términos de Gemini](https://ai.google.dev/gemini-api/terms) · [Cuotas de Gemini](https://ai.google.dev/gemini-api/docs/rate-limits)

## Orden de implementación al reanudar

1. **Menú por texto**. Mapear las rutas efectivas de administrador y activar navegación directa. Probar Inicio, Grados, Profesores, Revisión, Materias Pendientes y el resto del menú. Añadir resolución de año, sección y apertura de la sábana.
2. **Profesores por texto**. Implementar primero búsqueda y apertura de ficha. Después, reutilizar el alta y el editor para prellenar borradores tipados. Verificar permisos, coincidencias, correcciones, catálogos, deshacer y guardado manual. Probar la frase compuesta como recorrido visible y mantener los cambios de materias dentro del borrador.
3. **Micrófono y pruebas reales**. Medir transcripción, acentos, nombres, voz coloquial, números largos y el tiempo desde que termina la frase hasta que se ve el cambio. Comparar transcripción local y escritura de referencia con datos ficticios.
4. **Ampliación**. Probar otro modelo con la misma batería de frases compuestas y con redacciones nuevas que no aparezcan en sus ejemplos. Incorporar servidor remoto y respaldo local cuando el flujo base esté estable. Tratar Gemini informativo como una integración separada.

### Criterios de aceptación

| Caso | Resultado observable |
| --- | --- |
| «Abre Revisión» o «abre Materias Pendientes» | Se abre el módulo exacto del menú. |
| «Ábreme la sábana de segundo A» | Se resuelve el grado real, se abre su página y luego la sábana. Si falta la sección, se pide ese dato. |
| «Busca al profesor Rodríguez y ábrelo» | Una coincidencia abre su ficha. Varias muestran opciones. Sin coincidencia se conserva el formulario actual. |
| Alta por voz con pocos campos | Se abre el modal, se rellenan los campos solicitados y quedan visibles los campos faltantes. |
| Edición larga en un turno | Se muestran los pasos y se aplican todos y solo los cambios pedidos al borrador de la ficha elegida. |
| «Cambia la última s por z» o «corrige el último dígito a siete» | Solo cambia el carácter indicado y se puede deshacer. |
| Cédula fuera del rango, teléfono corto, correo inválido o materia inexistente | El campo queda señalado para revisión. La app conserva los demás valores aceptados. |
| «Guarda los cambios» por voz, cancelar o fallo de Ollama | La app conserva el control manual. En la prueba se debe verificar el estado de SQLite antes y después de cancelar, y el guardado solo al pulsar el botón. |
| Voz y teclado | La persona puede revisar lo que entendió el asistente, seguir el proceso en pantalla, corregir el borrador y usar Guardar con el teclado. |

## Archivos de prueba disponibles en la laptop

Los artefactos quedaron fuera del repositorio en `%TEMP%\school-voice-setup`. Estaban disponibles durante este traspaso. La carpeta temporal puede limpiarse con el tiempo. Las tablas y los casos de este archivo conservan los resultados y permiten reconstruir la evaluación.

| Archivo | Contenido |
| --- | --- |
| `resultados-ollama.json` | Comparación de navegación con cada comando, respuestas, tamaño y tiempos |
| `benchmark.py` | Banco de pruebas de navegación y medición de RAM en Windows |
| `evaluacion-formularios.json` | Casos del formulario, llamadas crudas, resultados de Zod y del borrador simulado |
| `evaluar-formularios.mjs` | Banco de pruebas de los 14 casos con los validadores reales importados desde el repositorio |
| `evaluacion-formularios-guiada.json` | Segunda prueba de ediciones y correcciones acotadas |
| `evaluacion-guiada.mjs` | Banco de pruebas con una herramienta específica y correcciones aplicadas de forma determinista |

Si los scripts siguen presentes, desde la raíz del repositorio se pueden repetir los ensayos del formulario. Los scripts consultan Ollama y usan validadores y datos ficticios. La evaluación guiada utiliza el tag exacto de Qwen 3.5.

```powershell
$pruebas = Join-Path $env:TEMP 'school-voice-setup'
$repositorio = (Get-Location).Path
node (Join-Path $pruebas 'evaluar-formularios.mjs') $repositorio 'qwen3:0.6b' 'qwen3.5:0.8b-q8_0'
node (Join-Path $pruebas 'evaluacion-guiada.mjs') $repositorio
```