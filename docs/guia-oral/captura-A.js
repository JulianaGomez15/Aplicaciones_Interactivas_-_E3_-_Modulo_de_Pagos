// Corrida A: autorizacion automatica (sorteo), con los pesos por defecto.
const { chromium } = require('playwright');
const fs = require('fs');
const { crear, preparar, autorizar } = require('./swagger-lib');
const [, , logFile, outDir] = process.argv;
const PEDIDO_3 = '00000000-0000-0000-0001-000000000003';
const PEDIDO_2 = '00000000-0000-0000-0001-000000000002';
const ANA = '00000000-0000-0000-0000-000000000001';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 }, deviceScaleFactor: 1.6 });
  await preparar(page);
  await page.screenshot({ path: outDir + '/swagger-inicio.png' });
  const s = crear(page, logFile, outDir);

  // Login y Authorize
  const login = await s.ejecutar('login', 'operations-Auth',
    { body: { username: 'demo', password: 'demo123' } });
  await s.cerrar('operations-Auth');
  await autorizar(page, login.cuerpo.token, outDir, 'authorize');

  // CU-08: registrar medio de pago
  const medio = await s.ejecutar('cu08-ok', 'operations-Medios_de_pago-API-07_registrarMedioPago',
    { body: { tipo: 'TARJETA_DEBITO', numero: '4000 0000 0000 0002' }, headers: true });
  const M = medio.cuerpo.codigoMedioPago;
  await s.ejecutar('cu08-error', 'operations-Medios_de_pago-API-07_registrarMedioPago',
    { body: { tipo: 'TARJETA_DEBITO', numero: '1234' } });
  await s.cerrar('operations-Medios_de_pago-API-07_registrarMedioPago');

  // CU-01: iniciar pago hasta que salga APROBADO (cada intento no aprobado deja reintentar)
  let intento = 0, pago = null;
  const intentos = [];
  while (true) {
    intento++;
    const r = await s.ejecutar('cu01-intento-' + intento, 'operations-Pagos-API-01_iniciarPago', {
      body: { codigoPedido: PEDIDO_3, codigoUsuario: ANA, codigoMedioPago: M, monto: 32000.00, moneda: 'ARS',
              claveControl: 'oral-' + intento }, headers: true });
    intentos.push({ intento, estado: r.cuerpo.estado, motivo: r.cuerpo.motivo });
    if (r.cuerpo.estado === 'APROBADO') { pago = r.cuerpo; break; }
    if (intento > 15) throw new Error('no salio APROBADO');
  }
  fs.writeFileSync(outDir + '/cu01-intentos.json', JSON.stringify(intentos, null, 2));
  const clave = 'oral-' + intento;
  // CU-09: misma clave y mismos datos -> 200; misma clave con otro monto -> 409
  await s.ejecutar('cu09-repetido', 'operations-Pagos-API-01_iniciarPago', {
    body: { codigoPedido: PEDIDO_3, codigoUsuario: ANA, codigoMedioPago: M, monto: 32000.00, moneda: 'ARS',
            claveControl: clave } });
  await s.ejecutar('cu09-conflicto', 'operations-Pagos-API-01_iniciarPago', {
    body: { codigoPedido: PEDIDO_3, codigoUsuario: ANA, codigoMedioPago: M, monto: 31000.00, moneda: 'ARS',
            claveControl: clave } });
  // CU-01 error: monto distinto al total del pedido 2 (8500.50)
  await s.ejecutar('cu01-error-monto', 'operations-Pagos-API-01_iniciarPago', {
    body: { codigoPedido: PEDIDO_2, codigoUsuario: ANA, codigoMedioPago: M, monto: 100.00, moneda: 'ARS',
            claveControl: 'oral-monto-mal' } });
  // CU-01 error: el pedido 3 ya tiene un pago aprobado
  await s.ejecutar('cu01-error-duplicado', 'operations-Pagos-API-01_iniciarPago', {
    body: { codigoPedido: PEDIDO_3, codigoUsuario: ANA, codigoMedioPago: M, monto: 32000.00, moneda: 'ARS',
            claveControl: 'oral-otra-clave' } });
  await s.cerrar('operations-Pagos-API-01_iniciarPago');

  // CU-04: consultar pago
  await s.ejecutar('cu04-ok', 'operations-Pagos-API-04_consultarPago', { params: { codigoPago: pago.codigoPago } });
  await s.ejecutar('cu04-error', 'operations-Pagos-API-04_consultarPago',
    { params: { codigoPago: '11111111-2222-3333-4444-555555555555' } });
  await s.cerrar('operations-Pagos-API-04_consultarPago');

  // CU-06: listar pagos con filtro de estado
  await s.ejecutar('cu06-ok', 'operations-Pagos-API-06_listarPagos', { selects: { estado: 'APROBADO' }, params: { desde: '', hasta: '' } });
  await s.cerrar('operations-Pagos-API-06_listarPagos');
  // CU-07: pagos de un pedido (reabro para limpiar el filtro de estado)
  await page.reload(); await preparar(page); await autorizar(page, login.cuerpo.token, outDir, null);
  await s.ejecutar('cu07-ok', 'operations-Pagos-API-06_listarPagos', { params: { codigoPedido: PEDIDO_3, desde: '', hasta: '' } });
  await s.cerrar('operations-Pagos-API-06_listarPagos');

  // CU-05: reembolso parcial, exceso y total
  await s.ejecutar('cu05-parcial', 'operations-Pagos-API-05_reembolsarPago', { params: { codigoPago: pago.codigoPago },
    body: { monto: 12000.00, motivo: 'Faltó un producto', claveControl: 'oral-reembolso-1' } });
  await s.ejecutar('cu05-error', 'operations-Pagos-API-05_reembolsarPago', { params: { codigoPago: pago.codigoPago },
    body: { monto: 25000.00, motivo: 'Excedido', claveControl: 'oral-reembolso-2' } });
  await s.ejecutar('cu05-total', 'operations-Pagos-API-05_reembolsarPago', { params: { codigoPago: pago.codigoPago },
    body: { monto: 20000.00, motivo: 'Pedido cancelado', claveControl: 'oral-reembolso-3' } });
  await s.cerrar('operations-Pagos-API-05_reembolsarPago');

  // CU-10: historial
  await s.ejecutar('cu10-ok', 'operations-Pagos-API-08_consultarHistorial', { params: { codigoPago: pago.codigoPago } });
  await s.cerrar('operations-Pagos-API-08_consultarHistorial');

  // CU-11: baja del medio de pago, y despues ese medio ya no sirve para pagar
  await s.ejecutar('cu11-ok', 'operations-Medios_de_pago-API-09_eliminarMedioPago', { params: { codigoMedioPago: M }, headers: true });
  await s.ejecutar('cu11-error', 'operations-Medios_de_pago-API-09_eliminarMedioPago',
    { params: { codigoMedioPago: '11111111-2222-3333-4444-555555555555' } });
  await s.cerrar('operations-Medios_de_pago-API-09_eliminarMedioPago');
  await s.ejecutar('cu11-despues', 'operations-Pagos-API-01_iniciarPago', {
    body: { codigoPedido: PEDIDO_2, codigoUsuario: ANA, codigoMedioPago: M, monto: 8500.50, moneda: 'ARS',
            claveControl: 'oral-medio-dado-de-baja' } });

  s.guardar();
  fs.writeFileSync(outDir + '/datos.json', JSON.stringify({ medio: M, pago: pago.codigoPago, clave }, null, 2));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
