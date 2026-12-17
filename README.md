# Portal del grupo

Una sola web para los socios con todas las sociedades del grupo, cada una por separado (no se suman):
La Negra Tomasa (Noldian Market), Trattoria Sant Arcangelo (Sant Arcangelo) y apARTments (Monte Segade).

- `index.html`: la página (GitHub Pages). No lleva datos.
- `apps-script/Codigo.gs`: script «Portal del grupo» (cuenta direccion.lanegratomasa@gmail.com). Usuarios, permisos por sociedad
  y lectura del resumen de cada sociedad. El archivo `acceso.gs` (huella inicial) solo está en el proyecto.
- `apps-script/sociedades/grupo_restaurante.gs`: archivo `grupo.gs` de los scripts de La Negra y de la Trattoria
  (acción `grupoResumen`). El de apARTments está en su propio repositorio.
- `fuente/`: plantilla, estilos y `construir.py` para generar `index.html`.

## Añadir una sociedad nueva
1. Su script tiene que contestar a la acción `grupoResumen` comprobando el identity token (copiar `grupo_restaurante.gs`
   si es un restaurante con el mismo formato, o el bloque «Portal del grupo» de apARTments).
2. Añadirla a `SOCIEDADES` en `Codigo.gs` (id, nombre, empresa, tipo, color, panel, url) y publicar una versión nueva.
3. Desde la pestaña «Usuarios» del portal, marcarla a quien la deba ver (quien tenga «Todas» la ve sola).
