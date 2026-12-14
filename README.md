# Carga

Bitácora y coach de gimnasio. Registras tus series desde el teléfono y la app compara con la vez anterior, te dice si subir, mantener o bajar cada peso, y te avisa cuándo conviene una semana de descarga.

Es una página estática: no necesita servidor, instalación ni librerías.

## Publicarla en GitHub Pages

1. En GitHub Desktop elige este repositorio, escribe un resumen (por ejemplo, "Primera versión"), pulsa **Commit to main** y luego **Publish branch** o **Push origin**.
2. En github.com abre el repositorio. Con una cuenta gratuita tiene que ser **público** para usar Pages (Settings → General → Change visibility).
3. Ve a **Settings → Pages**. En *Branch* elige `main` y `/ (root)`, y pulsa **Save**.
4. En uno o dos minutos queda en `https://TU-USUARIO.github.io/ejercicios/` (la última parte es el nombre del repositorio en GitHub).

Para actualizarla, repite solo el paso 1.

## Instalarla en el teléfono

- **iPhone (Safari):** Compartir → Agregar a pantalla de inicio. Ábrela siempre desde ese ícono: los datos del ícono y los de Safari son independientes, y Safari puede borrar los de páginas que no visitas por varios días.
- **Android (Chrome):** menú ⋮ → Agregar a pantalla principal.

Después de la primera visita funciona sin señal.

## Dónde quedan tus datos

El repositorio es público, pero **tu historial no se sube a él**. Queda en el navegador de tu teléfono; cualquier otra persona que abra la página parte con la suya vacía.

Para no depender de un solo teléfono:

- **Respaldo manual:** Ajustes → Descargar JSON / Importar. Importar suma, no duplica.
- **Copia automática (opcional):** guarda el JSON en un Gist secreto de tu cuenta y lo sincroniza entre dispositivos.
  1. En GitHub: Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
  2. En *Account permissions* pon **Gists: Read and write**. No des ningún otro permiso.
  3. Copia el token y pégalo en Ajustes → Copia automática en GitHub.

  El token queda solo en ese navegador; no lo escribas nunca en los archivos del repositorio. Un Gist secreto no aparece en búsquedas, pero quien tenga el enlace puede verlo. El almacenamiento del navegador se comparte entre todas las páginas de tu mismo `usuario.github.io`, así que evita publicar ahí código que no conozcas.

## Cómo decide el coach

Compara cada ejercicio con la última vez que lo hiciste **en la misma rutina**. El press militar después de pecho no rinde igual que al comenzar el día de brazo.

| Situación | Recomendación |
|---|---|
| Promedias 8 o más y ninguna serie baja de 7 | Sube un salto de peso |
| La primera serie llega a 10 y promedias 8 | Sube |
| Pasas de 8, pero el próximo salto es muy grande para ti | Mantén hasta hacer las repeticiones que te indica |
| Estás dentro del rango | Mantén y busca una repetición más |
| Quedas bajo el mínimo dos veces, o muy por debajo una vez | Baja un poco |
| Tres veces sin avanzar | Baja 10% y vuelve a subir |
| Más de 16 días sin hacerlo | Retoma 10% más liviano |

La tabla usa el rango de fábrica, 6–8 repeticiones al fallo; si cambias el rango en Ajustes, las reglas se adaptan. El coach no pregunta cómo te sentiste: decide solo con peso y repeticiones. Un salto es "muy grande" cuando, al subir, se estima que caerías bajo el mínimo del rango.

**Semana de descarga:** suma señales de fatiga: semanas seguidas entrenando (desde 4), y porcentaje de ejercicios que bajaron o están estancados. Con 8 semanas seguidas la recomienda siempre; con fatiga clara, desde la tercera. En descarga propone la mitad de las series y cerca de 10% menos de peso.

Son reglas generales de entrenamiento, no consejo médico.

## Para modificarla

| Archivo | Contenido |
|---|---|
| `data.js` | Rutinas y ejercicios iniciales |
| `coach.js` | Reglas del coach y cálculos |
| `app.js` | Pantallas |
| `charts.js` | Gráficos |
| `sync.js` | Copia en GitHub Gist |
| `sw.js` | Uso sin conexión |

Pruebas (requiere Node 20 o superior): `node --test tests/coach.test.mjs tests/sync.test.mjs`

Agrega `?demo` a la dirección para ver la app con datos de ejemplo.
