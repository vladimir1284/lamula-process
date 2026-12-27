# Coti Mini v1

Desde la raíz, con las dependencias del proyecto y Python 3.9+, ejecutá
`pnpm coti:dataset`. Genera en `.coti/mini` tres JSONL y un notebook
autocontenido con los scripts y el corpus sintético. No lee SQLite ni claves.
Regeneralo después de editar los scripts. El corpus v7.1 reserva 200 pruebas.
De los otros 800 se aparta un 10 % por categoría mediante hash del ID para
validación. Las plantillas parecidas pueden inflar el resultado.

En https://colab.research.google.com/ seleccioná Archivo → Subir notebook,
elegí `.coti/mini/train.ipynb` y usá un entorno nuevo con GPU y PyTorch.
Ejecutá todo. La primera evaluación usa Qwen3-0.6B sin ajustar. Se entrena
solo sobre los tokens de respuesta y se guarda la época con menor pérdida
de validación. Conservá el ZIP descargado y la revisión del modelo impresa.
El adaptador requiere el modelo base. No se despliega en Coti.

Extraé base.jsonl y mini.jsonl del ZIP en `.coti/mini` del mismo corpus
y ejecutá `pnpm coti:mini:eval`. Compará local_subset con el intérprete local.
Los tiempos son promedios por entrada en lotes de ocho en GPU. Medí aparte
la latencia en Oracle. JSON indica sintaxis. Para acciones se compara el
objeto completo. Para answer se comprueba estructura y texto no vacío.
Revisá manualmente la calidad del texto y las acciones incorrectas.
El contador de acciones indebidas cubre propuestas ante answer, askTime
y reset. No garantiza seguridad. Antes de integrar, probá conversaciones
independientes anonimizadas y conservá la validación y confirmación de Coti.

## Sustituir Qwen2.5 en el Swarm existente

1. Abrí `convert.ipynb` en una sesión nueva de Colab y ejecutá todo.
   Al solicitarlo, subí el ZIP original de Coti Mini v1. El notebook
   verifica los hashes del adaptador y usa la revisión base del entrenamiento.
   Conservá el commit de llama.cpp y el SHA-256 que imprime.
2. La última celda transfiere el GGUF de Colab a Oracle por SSH.
   En una sesión SSH de confianza en Oracle, prepará el directorio con
   `sudo install -d -o "$USER" -m 755 /opt/coti/models`. Usá la dirección
   SSH real de la instancia y ese usuario. El puerto debe ser accesible desde
   Colab. Seguí las instrucciones de la celda para autorizar una clave temporal
   restringida a recibir ese modelo y pegar la huella pública del servidor.
   Nunca subas tu clave privada. El receptor verifica SHA-256 antes de
   reemplazar el archivo. Al terminar, incluso si falla, ejecutá en Oracle
   `sed -i '/ coti-temporal$/d' ~/.ssh/authorized_keys`.
   El stack asume un nodo. Con varios nodos restringí la ubicación al nodo
   que contiene el modelo.
3. Guardá el YAML anterior. Editá **el mismo stack** con `stack.yml`.
   Al actualizar habrá una interrupción breve. Se conserva el volumen anterior
   sin montarlo para poder volver a Qwen2.5. No se publica otro puerto.
4. Con la autenticación habitual consultá `https://llama.ladetec.com/v1/models`
   y verificá el alias `coti-mini-v1`. Si falla, revisá el estado de las tareas
   y restaurá el YAML anterior si Swarm no revirtió la actualización.
   Antes de conectar herramientas, repetí las pruebas con el mismo prompt
   de entrenamiento y verificá las propuestas indebidas.

## Probar Oracle desde Process

En el archivo local `.env` usá `COTI_MINI_URL=https://llama.ladetec.com/v1`,
`COTI_MINI_MODEL=coti-mini-v1`, `COTI_MINI_USER` y `COTI_MINI_PASSWORD` de
Basic Auth. El servidor solo admite ese destino y rechaza redirecciones.
Las credenciales quedan en Node.

- `pnpm coti:mini:health` comprueba la salud y el alias con autenticación.
- `pnpm coti:mini:dev` inicia Process en localhost. Aceptá las condiciones y
  marcá Coti Mini en el chat. El modo híbrido da prioridad al intérprete local.
  Desmarcá el modo híbrido para consultar siempre a Oracle. Las respuestas se
  validan y las propuestas requieren confirmación. El modo OpenRouter sigue
  disponible con su comando anterior.
- `pnpm coti:mini:benchmark` regenera las entradas y envía 200 consultas
  sintéticas secuenciales, sin ejecutar herramientas. Guarda las salidas en
  `.coti/mini/oracle-<fecha>.jsonl` y muestra los resultados.
  Para repetir la evaluación sin red usá `pnpm coti:mini:eval RUTA_JSONL`.
  Los tiempos de Oracle incluyen HTTPS. Los de Colab son promedios por lote.

### Experimento v2

#### Plan antes de entrenar

1. Congelar una prueba de diálogos completos con variantes sintéticas de los errores observados. Reservar familias enteras para prueba y excluir los textos originales de SQLite. Medir v1 en modo híbrido y con el modelo solo sobre los mismos diálogos.
2. Ampliar el contexto de inferencia y entrenamiento con el tamaño del lote, índice activo, producto, elevación y acciones disponibles. Actualizar el validador y el servidor junto con el generador. La aplicación debe verificar el estado real antes de ejecutar cada acción.
3. Añadir ejemplos positivos y negativos para cada fila. Evaluar cada turno y el estado final del visor con pruebas de integración.

| Escenario                                                       | Resultado esperado                                                                                                                              |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Cambiar de ayer a hoy y reducir a tres después de fijar la hora | Conservar la hora y cargar tres si hay suficientes                                                                                              |
| Pedir el primer PPI durante la descarga                         | Ejecutarlo una sola vez al terminar y descartarlo si se cancela                                                                                 |
| Primera → siguiente → última                                    | Avanzar desde la activa sin aclaraciones innecesarias. Avisar al llegar al límite                                                               |
| Activar ejes en el PPI                                          | Si falta la herramienta, explicar la limitación sin cambiar de tema                                                                             |
| Abrir todo el lote a igual elevación                            | Evitar un avance individual. Hasta implementar la acción, explicar la limitación. Si falta el ángulo exacto, pedir permiso antes de aproximarlo |

4. Entrenar LoRA en Colab tras validar las etiquetas. Comparar el adaptador y el GGUF Q4_K_M en Oracle. Registrar aciertos por intención, diálogos completos, acciones indebidas, JSON válido y latencias p50/p95. Mantener separados los 200 casos históricos y los nuevos.
5. Criterios propuestos para sustituir v1 en modo híbrido: igualar o superar su resultado en la prueba histórica, mejorar los diálogos completos y obtener cero acciones indebidas en la batería de prueba. Mantener v1 disponible para revertir.

Ejecuta `pnpm coti:dataset:v2` y abre `.coti/mini-v2/train.ipynb` en un entorno de Colab con GPU. La generación no lee SQLite ni sustituye los archivos de v1. Los 200 primeros casos de prueba proceden de v1 con las etiquetas adaptadas. Evalúa aparte los casos nuevos de cantidades, correcciones y rechazo antes de comparar porcentajes.

En las cargas se usan `order` (latest o from), `limit` (1 a 12), `date` (today, yesterday o fecha ISO), `from` (vacío para latest) y `text` vacío. El contexto sintético `previous` lleva la selección anterior. El validador `parseV2` proyecta la salida a los argumentos de la herramienta. La integración activa sigue usando el protocolo v1 y resuelve las correcciones localmente. El cuaderno descarga el adaptador y las predicciones en coti-mini-v2.zip, sin pesos completos. No despliegues ese adaptador sobre el servicio v1 sin adaptar el protocolo de inferencia y evaluar el resultado.
