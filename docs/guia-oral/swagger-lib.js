// Helpers para manejar el Swagger UI real y capturar pantalla + consola de cada paso.
const fs = require('fs');
const path = require('path');

const CSS = `
  .opblock-description-wrapper .opblock-description, .responses-wrapper .responses-table:not(.live-responses-table),
  .curl-command, .download-contents, .opblock .opblock-section-header .tab-header .tab-item:not(.active) { display: none !important; }
  .swagger-ui .microlight { max-height: none !important; }
  .swagger-ui .highlight-code > .microlight { max-height: 340px !important; }
  .swagger-ui .renderedMarkdown p { margin: 0 }
  .swagger-ui textarea.body-param__text { min-height: 0 !important; height: 175px !important; }
`;

function crear(page, logFile, outDir) {
  const manifest = {};
  let consolaDesde = fs.statSync(logFile).size;

  function consolaNueva() {
    const todo = fs.readFileSync(logFile, 'utf8');
    const nuevo = todo.slice(consolaDesde);
    consolaDesde = Buffer.byteLength(todo, 'utf8');
    return nuevo;
  }

  async function abrir(id) {
    const op = page.locator(`[id^="${id}"]`);
    await op.scrollIntoViewIfNeeded();
    if (!(await op.evaluate(e => e.classList.contains('is-open')))) {
      await op.locator('.opblock-summary').first().click();
    }
    const tryOut = op.locator('button.try-out__btn');
    await tryOut.first().waitFor();
    if ((await tryOut.first().textContent()).includes('Try it out')) {
      await tryOut.first().click();
      await op.locator('button.execute').first().waitFor();
    }
    return op;
  }

  // Ejecuta una operacion del Swagger y guarda captura, respuesta y consola con el nombre dado.
  async function ejecutar(nombre, id, { params = {}, selects = {}, body = null, headers: verHeaders = false } = {}) {
    consolaNueva();
    const op = await abrir(id);
    const limpiar = op.locator('button.btn-clear');
    if (await limpiar.count()) await limpiar.first().click();
    for (const [k, v] of Object.entries(params)) {
      const input = op.locator(`tr[data-param-name="${k}"] input`).first();
      await input.fill(String(v));
    }
    for (const [k, v] of Object.entries(selects)) {
      await op.locator(`tr[data-param-name="${k}"] select`).first().selectOption(String(v));
    }
    if (body !== null) {
      await op.locator('textarea.body-param__text').first().fill(JSON.stringify(body, null, 2));
    }
    await op.locator('button.execute').first().click();
    await op.locator('.live-responses-table tbody .response-col_status').first().waitFor();
    await page.waitForTimeout(500);
    const status = (await op.locator('.live-responses-table tbody .response-col_status').first().textContent()).trim();
    const cuerpo = await op.locator('.live-responses-table tbody .response-col_description pre').first()
      .textContent().catch(() => '');
    const headers = await op.locator('.live-responses-table tbody .response-col_description pre').nth(1)
      .textContent().catch(() => '');
    await op.evaluate((e, mostrar) => {
      for (const h of e.querySelectorAll('.live-responses-table h5')) {
        if (h.textContent.includes('Response headers')) {
          h.style.display = mostrar ? '' : 'none';
          if (h.nextElementSibling) h.nextElementSibling.style.display = mostrar ? '' : 'none';
        }
      }
    }, verHeaders);
    await op.scrollIntoViewIfNeeded();
    await op.screenshot({ path: path.join(outDir, nombre + '.png') });
    await page.waitForTimeout(300);
    const consola = consolaNueva();
    manifest[nombre] = { id, status, cuerpo, headers, consola };
    console.log(`${nombre}: ${status}`);
    return { status, cuerpo: cuerpo ? safeJson(cuerpo) : null, consola };
  }

  async function cerrar(id) {
    const op = page.locator(`[id^="${id}"]`);
    if (await op.evaluate(e => e.classList.contains('is-open'))) {
      await op.locator('.opblock-summary').first().click();
    }
  }

  function guardar() {
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  }

  return { ejecutar, cerrar, guardar, consolaNueva, manifest };
}

function safeJson(t) { try { return JSON.parse(t); } catch { return t; } }

async function preparar(page) {
  await page.goto('http://localhost:8089/swagger-ui/index.html');
  await page.waitForSelector('.opblock');
  await page.addStyleTag({ content: CSS });
}

async function autorizar(page, token, outDir, nombre) {
  await page.locator('button.authorize').first().click();
  const modal = page.locator('.modal-ux');
  await modal.waitFor();
  await modal.locator('input').first().fill(token);
  if (nombre) await modal.screenshot({ path: path.join(outDir, nombre + '.png') });
  await modal.locator('button.authorize').first().click();
  await page.waitForTimeout(300);
  if (nombre) await modal.screenshot({ path: path.join(outDir, nombre + '-ok.png') });
  await modal.locator('button.btn-done, button.close-modal').first().click();
}

module.exports = { crear, preparar, autorizar };
