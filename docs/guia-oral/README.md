# Guía para el oral

`Guia oral - Modulo de Pagos.pdf`: cada caso de uso explicado en tres pasos (consola, Swagger y código), con lo que
conviene decir, los errores para mostrar y preguntas probables.

## De dónde sale

- `NN-*.html`: el texto de la guía, por capítulos. Los diagramas están escritos en Mermaid dentro de cada archivo.
- `capturas/`: salidas reales de la aplicación. `automatico/` y `manual/` tienen las capturas del Swagger
  (`.jpg`) y un `manifest.json` con la respuesta y la consola de cada paso; `sorteo/` tiene los resultados no aprobados
  del sorteo. Los generan `captura-A.js` (modo automático) y `captura-B.js` (modo manual) con la aplicación levantada.
- `generar.js`: arma el PDF. Completa la consola, las respuestas y las capturas desde `capturas/`, y copia los
  fragmentos de código directamente de `src/main/java`, así los números de línea siempre coinciden con el código.

## Regenerar

Hace falta Node con `playwright`, `mermaid` (probado con 11.4.1) y `highlight.js` (11.9.0), y las fuentes Carlito,
Liberation Sans y Liberation Mono.

```bash
npm install --prefix /tmp/guia mermaid@11.4.1 highlight.js@11.9.0
```

```bash
node docs/guia-oral/generar.js /tmp/guia "docs/guia-oral/Guia oral - Modulo de Pagos.pdf"
```

Si cambia el código, alcanza con regenerar: los fragmentos se vuelven a leer. Si cambian las líneas que cita el texto
(por ejemplo "línea 101"), hay que actualizar esas referencias en los `.html`.
