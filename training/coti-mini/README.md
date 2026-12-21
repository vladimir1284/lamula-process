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
