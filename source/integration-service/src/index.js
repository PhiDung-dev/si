// ============================================================
//  INTEGRATION SERVICE - diem khoi dong
//  Day la "lop keo dan" giua 4 he thong cua ABC Retail.
//
//  Cau truc 3 tang (API-led Connectivity):
//    src/system-api/      <- boc he thong cu, dich ten truong
//    src/process-api/     <- logic nghiep vu
//    src/experience-api/  <- dong goi cho tung loai client
//    src/messaging/       <- RabbitMQ: publish va consume
//    src/ai/              <- AI anh xa du lieu POS cu
// ============================================================

const express = require('express');
const systemApi = require('./system-api');
const messaging = require('./messaging');
const orders = require('./process-api/orders');
const consumers = require('./process-api/consumers');
const experience = require('./experience-api');
const aiMapper = require('./ai/mapper');

const app = express();
app.use(express.json());

// Ghi log moi request kem ma tuong quan do Kong gan vao
app.use((req, res, next) => {
  req.correlationId = req.headers['x-correlation-id'] || '-';
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} cid=${req.correlationId}`);
  next();
});

// Tra loi theo mot cau truc loi DUY NHAT cho moi endpoint
function sendError(res, err, correlationId) {
  const status = err.status || 500;
  res.status(status).json({
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message: err.message || 'Loi khong xac dinh',
      details: err.details || {},
      correlationId
    }
  });
}

// ------------------------------------------------------------
//  /health - moi service deu phai co. Dashboard va Docker dung no.
// ------------------------------------------------------------
app.get('/health', (req, res) => {
  res.json({ status: 'UP', service: 'integration-service', time: new Date().toISOString() });
});

// ------------------------------------------------------------
//  SCENARIO 2 - Tra ton kho (dong bo)
//  GET /api/v1/products/{sku}/stock
// ------------------------------------------------------------
app.get('/api/v1/products/:sku/stock', async (req, res) => {
  try {
    const data = await orders.checkStock(req.params.sku);
    res.json(data);
  } catch (err) {
    sendError(res, err, req.correlationId);
  }
});

// ------------------------------------------------------------
//  SCENARIO 1 - Tao don hang (bat dong bo)
//  POST /api/v1/orders
// ------------------------------------------------------------
app.post('/api/v1/orders', async (req, res) => {
  try {
    const { customerId, items } = req.body;
    if (!customerId || !Array.isArray(items) || items.length === 0) {
      return sendError(res, {
        code: 'VALIDATION_ERROR',
        message: 'Can co customerId va it nhat mot item',
        status: 400
      }, req.correlationId);
    }

    const order = await orders.createOrder({
      customerId,
      items,
      idempotencyKey: req.headers['idempotency-key'],
      correlationId: req.correlationId
    });

    res.status(201).json(order);
  } catch (err) {
    sendError(res, err, req.correlationId);
  }
});

app.get('/api/v1/orders/:orderId', (req, res) => {
  const order = orders.getOrder(req.params.orderId);
  if (!order) {
    return sendError(res, { code: 'ORDER_NOT_FOUND', message: 'Khong tim thay don hang', status: 404 }, req.correlationId);
  }
  res.json(order);
});

app.post('/api/v1/admin/dlq/replay', async (req, res) => {
  try {
    const replayed = await messaging.replayDlq('orders.dlq');
    console.log(`[admin] da day lai ${replayed} tin nhan tu orders.dlq vao exchange chinh`);
    res.json({
      ok: true,
      replayed,
      message: replayed > 0
        ? `Da day lai ${replayed} don hang tu DLQ de xu ly lai`
        : 'Hang doi orders.dlq hien dang trong'
    });
  } catch (err) {
    console.error('[admin] loi replay DLQ:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ------------------------------------------------------------
//  SCENARIO 5 - AI anh xa du lieu POS cu
//  POST /api/v1/ai/mapping
// ------------------------------------------------------------
app.post('/api/v1/ai/mapping', async (req, res) => {
  try {
    const result = await aiMapper.mapPosToCanonical(req.body);
    res.json(result);
  } catch (err) {
    sendError(res, err, req.correlationId);
  }
});

// ------------------------------------------------------------
//  Dashboard goi endpoint nay de ve man hinh giam sat
// ------------------------------------------------------------
app.get('/api/v1/dashboard/summary', async (req, res) => {
  try {
    res.json(await experience.dashboardSummary(messaging));
  } catch (err) {
    sendError(res, err, req.correlationId);
  }
});

app.use((req, res) => {
  sendError(res, { code: 'NOT_FOUND', message: `Khong co endpoint ${req.method} ${req.path}`, status: 404 }, req.correlationId);
});

// ------------------------------------------------------------
//  Khoi dong
// ------------------------------------------------------------
const PORT = Number(process.env.PORT || 4000);

async function start() {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[integration-service] dang chay o cong ${PORT}`);
  });

  // Ket noi RabbitMQ sau, de service van len duoc khi broker chua san sang
  try {
    await messaging.connect();
    await consumers.registerAll(messaging);
  } catch (err) {
    console.error('[integration-service] khong ket noi duoc RabbitMQ:', err.message);
    console.error('[integration-service] API dong bo van hoat dong binh thuong');
  }
}

start();