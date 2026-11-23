// Corrida B: modo manual (autorizacion.automatica=false). CU-02 y CU-03.
const { chromium } = require('playwright');
const fs = require('fs');
const { crear, preparar, autorizar } = require('./swagger-lib');
const [, , logFile, outDir] = process.argv;
const PEDIDO_3 = '00000000-0000-0000-0001-000000000003';
const PEDIDO_2 = '00000000-0000-0000-0001-000000000002';
const ANA = '00000000-0000-0000-0000-000000000001';
const log = fs.readFileSync(logFile, 'utf8');
const tarjeta = log.match(/Tarjeta de credito: (\S+)/)[1];
const billetera = log.match(/Billetera virtual:\s+(\S+)/)[1];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 }, deviceScaleFactor: 1.6 });
  await preparar(page);
  const s = crear(page, logFile, outDir);
  const login = await s.ejecutar('login', 'operations-Auth', { body: { username: 'demo', password: 'demo123' } });
  await s.cerrar('operations-Auth');
  await autorizar(page, login.cuerpo.token, outDir, null);

  const p1 = await s.ejecutar('cu02-pendiente', 'operations-Pagos-API-01_iniciarPago', {
    body: { codigoPedido: PEDIDO_3, codigoUsuario: ANA, codigoMedioPago: tarjeta, monto: 32000.00, moneda: 'ARS',
            claveControl: 'manual-1' } });
  const p2 = await s.ejecutar('cu03-pendiente', 'operations-Pagos-API-01_iniciarPago', {
    body: { codigoPedido: PEDIDO_2, codigoUsuario: ANA, codigoMedioPago: billetera, monto: 8500.50, moneda: 'ARS',
            claveControl: 'manual-2' } });
  await s.cerrar('operations-Pagos-API-01_iniciarPago');

  await s.ejecutar('cu02-ok', 'operations-Pagos-API-02_aprobarPago', { params: { codigoPago: p1.cuerpo.codigoPago } });
  await s.ejecutar('cu02-repetido', 'operations-Pagos-API-02_aprobarPago', { params: { codigoPago: p1.cuerpo.codigoPago } });
  await s.cerrar('operations-Pagos-API-02_aprobarPago');

  await s.ejecutar('cu03-ok', 'operations-Pagos-API-03_rechazarPago', { params: { codigoPago: p2.cuerpo.codigoPago },
    body: { motivo: 'Fondos insuficientes' } });
  await s.cerrar('operations-Pagos-API-03_rechazarPago');
  await s.ejecutar('cu02-error', 'operations-Pagos-API-02_aprobarPago', { params: { codigoPago: p2.cuerpo.codigoPago } });

  s.guardar();
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
