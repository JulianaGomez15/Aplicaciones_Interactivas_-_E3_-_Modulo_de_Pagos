// Genera la guia del oral en PDF.
// Uso: node docs/guia-oral/generar.js <carpeta con node_modules de mermaid y highlight.js> <salida.pdf>
//
// Los fragmentos NN-*.html tienen marcadores que este script completa con datos reales:
//   <pre class="consola" data-cap="automatico:cu01-intento-2"></pre>  salida de consola capturada
//   <pre class="consola" data-cap="sorteo:ERROR"></pre>               resultado del sorteo capturado
//   <pre class="consola" data-cap="arranque"></pre>                    lo que imprime al arrancar
//   <pre class="json" data-cap="manual:cu03-ok"></pre>                 cuerpo de la respuesta
//   <img data-cap="automatico:cu04-ok">                                captura del Swagger
//   <div class="codigo" data-archivo="services/PagoService.java" data-lineas="101-151" data-marcar="113"></div>
// El codigo se lee del repositorio en el momento de generar: los numeros de linea siempre coinciden.
const fs = require('fs');
const path = require('path');

const [, , modulos, salida] = process.argv;
const { chromium } = require(require.resolve('playwright'));
const hljs = require(path.join(modulos, 'node_modules/highlight.js'));
const mermaidJs = path.join(modulos, 'node_modules/mermaid/dist/mermaid.min.js');

const DIR = __dirname;
const RAIZ = path.resolve(DIR, '../..');
const FUENTES = path.join(RAIZ, 'src/main/java/ar/edu/uade/api/pagos');
const CAP = path.join(DIR, 'capturas');

const escapar = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const leerJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const manifiestos = {
  automatico: leerJson(path.join(CAP, 'automatico/manifest.json')),
  manual: leerJson(path.join(CAP, 'manual/manifest.json')),
};
const sorteo = leerJson(path.join(CAP, 'sorteo/resultados.json'));

function textoConsola(clave) {
  if (clave === 'arranque') {
    const log = fs.readFileSync(path.join(CAP, 'automatico/arranque-A.log'), 'utf8');
    const desde = log.indexOf('=== CASOS INVALIDOS');
    const hasta = log.indexOf('\n', log.indexOf('H2 console:'));
    return log.slice(desde, hasta);
  }
  const [grupo, nombre] = clave.split(':');
  const texto = grupo === 'sorteo' ? sorteo[nombre] : manifiestos[grupo][nombre].consola;
  if (texto === undefined) throw new Error('No hay consola para ' + clave);
  return texto.replace(/^\s*\n/, '').replace(/\s+$/, '');
}

// Colorea la salida igual que la consola real (Consola.java usa cian, verde, rojo y amarillo).
function pintarConsola(texto) {
  if (!texto.trim()) return '<span class="vacia">(la consola no imprime nada en esta operación)</span>';
  const fallo = /AUTORIZACION \[X\]|ERROR\s+\[X\]|No se realizo/.test(texto);
  return texto.split('\n').map(linea => {
    let l = escapar(linea);
    if (/^[+|]/.test(linea)) {
      if (linea.includes('RESULTADO:')) {
        return l.replace(/^\|(.*RESULTADO:.*?)(\s*)\|$/, (_, c, e) =>
          `<span class="borde">|</span><b class="${fallo ? 'rojo' : 'verde'}">${c}</b>${e}<span class="borde">|</span>`);
      }
      if (/^\|/.test(linea)) {
        return l.replace(/^\|(\s*)(\S[^|]*?)(\s+correlationId .*?)?(\s*)\|$/, (_, a, t, c, e) =>
          `<span class="borde">|</span>${a}<b>${t}</b>${c || ''}${e}<span class="borde">|</span>`);
      }
      return `<span class="borde">${l}</span>`;
    }
    return l.replace('[OK]', '<span class="verde">[OK]</span>')
      .replace('[X] ', '<span class="rojo">[X] </span>')
      .replace(/^(\s+\S+\s+)( -&gt; )/, '$1<span class="amarillo">$2</span>')
      .replace(/^(Rechazo esperado)/, '<span class="amarillo">$1</span>');
  }).join('\n');
}

function cuerpoRespuesta(clave) {
  const [grupo, nombre] = clave.split(':');
  const r = manifiestos[grupo][nombre];
  try { return JSON.stringify(JSON.parse(r.cuerpo), null, 2); } catch { return r.cuerpo.trim(); }
}

function rutaCaptura(clave) {
  const [grupo, nombre] = clave.split(':');
  const f = path.join(CAP, grupo, nombre + '.jpg');
  if (!fs.existsSync(f)) throw new Error('Falta la captura ' + f);
  return 'file://' + f;
}

function bloqueCodigo(archivo, lineas, marcar) {
  const ruta = path.join(FUENTES, archivo);
  const todas = fs.readFileSync(ruta, 'utf8').split('\n');
  const [desde, hasta] = lineas.split('-').map(Number);
  if (!(desde >= 1 && hasta <= todas.length && desde <= hasta)) throw new Error(`Lineas fuera de rango: ${archivo} ${lineas}`);
  const marcadas = new Set();
  for (const parte of (marcar || '').split(',').filter(Boolean)) {
    const [a, b] = parte.split('-').map(Number);
    for (let i = a; i <= (b || a); i++) marcadas.add(i);
  }
  const lenguaje = archivo.endsWith('.properties') ? 'properties' : 'java';
  const filas = [];
  for (let n = desde; n <= hasta; n++) {
    const html = hljs.highlight(todas[n - 1] || ' ', { language: lenguaje, ignoreIllegals: true }).value || ' ';
    filas.push(`<div class="fila${marcadas.has(n) ? ' marcada' : ''}"><span class="nro">${n}</span><span class="src">${html}</span></div>`);
  }
  const nombre = archivo.endsWith('.properties') ? 'src/main/resources/' + path.basename(archivo) : archivo;
  return `<div class="archivo">${nombre} <span>· líneas ${desde} a ${hasta}</span></div><div class="lineas">${filas.join('')}</div>`;
}

function procesar(html) {
  html = html.replace(/<pre class="consola" data-cap="([^"]+)"><\/pre>/g,
    (_, c) => `<pre class="consola">${pintarConsola(textoConsola(c))}</pre>`);
  html = html.replace(/<pre class="json" data-cap="([^"]+)"><\/pre>/g,
    (_, c) => `<pre class="json">${escapar(cuerpoRespuesta(c))}</pre>`);
  html = html.replace(/<img([^>]*?) data-cap="([^"]+)"/g, (_, attrs, c) => `<img${attrs} src="${rutaCaptura(c)}"`);
  html = html.replace(/<div class="codigo" data-archivo="([^"]+)" data-lineas="([^"]+)"(?: data-marcar="([^"]*)")?><\/div>/g,
    (_, a, l, m) => `<div class="codigo">${bloqueCodigo(a === 'application.properties' ? '../../../../../../resources/application.properties' : a, l, m)}</div>`);
  return html;
}

const fragmentos = fs.readdirSync(DIR).filter(f => /^\d\d-.*\.html$/.test(f)).sort();
const cuerpo = procesar(fragmentos.map(f => fs.readFileSync(path.join(DIR, f), 'utf8')).join('\n'));
const css = fs.readFileSync(path.join(DIR, 'estilo.css'), 'utf8')
  + fs.readFileSync(path.join(modulos, 'node_modules/highlight.js/styles/github.css'), 'utf8');
const documento = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>${css}</style></head>
<body>${cuerpo}</body></html>`;
fs.writeFileSync(path.join(path.dirname(salida), 'guia-oral.html'), documento);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + path.join(path.dirname(salida), 'guia-oral.html'), { waitUntil: 'load' });
  await page.addScriptTag({ path: mermaidJs });
  await page.evaluate(async () => {
    const fuente = '"Liberation Sans", Arial, sans-serif';
    mermaid.initialize({
      startOnLoad: false, theme: 'base', securityLevel: 'loose', fontFamily: fuente,
      themeVariables: { fontFamily: fuente, fontSize: '15px', primaryColor: '#e8f0fb', primaryBorderColor: '#2f5597',
                        lineColor: '#555', primaryTextColor: '#111' },
      flowchart: { useMaxWidth: false, htmlLabels: true, curve: 'basis', nodeSpacing: 28, rankSpacing: 34, padding: 10,
                   wrappingWidth: 520 },
      sequence: { useMaxWidth: false, mirrorActors: false, messageMargin: 14, actorMargin: 30, height: 38,
                  messageFontSize: 15, actorFontSize: 15, noteFontSize: 14 },
    });
    await document.fonts.ready;
    await mermaid.run({ querySelector: 'pre.mermaid' });
    const CM = 37.795;
    for (const fig of document.querySelectorAll('figure.diagrama')) {
      const svg = fig.querySelector('svg');
      const [, , w, h] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
      const alto = parseFloat(fig.dataset.alto || '12') * CM;
      const escala = Math.min((17 * CM) / w, alto / h, 1.1);
      svg.removeAttribute('style');
      svg.setAttribute('width', Math.floor(w * escala));
      svg.setAttribute('height', Math.floor(h * escala));
      fig.dataset.medida = `${Math.round(w)}x${Math.round(h)} -> ${escala.toFixed(2)}`;
    }
  });
  console.log(await page.evaluate(() => [...document.querySelectorAll('figure.diagrama')]
    .map(f => (f.querySelector('figcaption') || {}).textContent.slice(0, 28) + ': ' + f.dataset.medida).join('\n')));
  const imgs = await page.evaluate(() => [...document.images].filter(i => !i.naturalWidth).map(i => i.src));
  if (imgs.length) throw new Error('Imagenes que no cargaron: ' + imgs.join(', '));
  const pie = `<div style="font-family: Carlito, sans-serif; font-size: 8.5pt; width: 100%; margin: 0 1.6cm;
    display: flex; justify-content: space-between; color: #555; border-top: 1px solid #2f5597; padding-top: 3pt;">
    <span>Guía para el oral · Módulo de Pagos · Grupo 3</span>
    <span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`;
  await page.pdf({ path: salida, format: 'A4', printBackground: true, displayHeaderFooter: true,
    headerTemplate: '<span></span>', footerTemplate: pie,
    margin: { top: '1.5cm', bottom: '1.7cm', left: '1.6cm', right: '1.6cm' } });
  await browser.close();
  console.log('PDF generado: ' + salida);
})().catch(e => { console.error(e); process.exit(1); });
