// Dashboard cho CEO - backend toi gian
const express = require('express');
const axios = require('axios');
const crypto = require('crypto');

const app = express();
app.use(express.json());
app.use(express.static('public'));

const GATEWAY = process.env.GATEWAY_URL || 'http://kong:8000';
const JWT_ISSUER = process.env.JWT_ISSUER || 'ecommerce-web';
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  console.error('[dashboard] LOI: Thieu bien moi truong JWT_SECRET trong file .env');
  process.exit(1);
}

// Tu dong ky JWT 1 lan duy nhat bang secret cua nhom (han dung 30 ngay)
function taoJwtToken(secret, iss = JWT_ISSUER) {
  const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({
    iss,
    exp: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60
  });
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

// Tao 1 client axios dung chung: moi request qua Kong deu tu dong co Authorization
const gateway = axios.create({
  baseURL: GATEWAY,
  timeout: 4000,
  headers: {
    Authorization: `Bearer ${taoJwtToken(JWT_SECRET)}`
  }
});

// Lay tom tat tu Integration Service, di qua Gateway
app.get('/api/summary', async (req, res) => {
  try {
    const { data } = await gateway.get('/api/v1/dashboard/summary');
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: 'Khong goi duoc Integration Service', detail: err.message });
  }
});

// Nut "Chay kich ban" tren giao dien goi vao day
app.post('/api/run/:scenario', async (req, res) => {
  const s = req.params.scenario;
  try {
    if (s === 'stock') {
      const { data } = await gateway.get('/api/v1/products/SKU123/stock');
      return res.json({ ok: true, result: data });
    }
    if (s === 'order') {
      const { data } = await gateway.post('/api/v1/orders', {
        customerId: 'CUS-001',
        items: [{ sku: 'SKU123', quantity: 2 }]
      });
      return res.json({ ok: true, result: data });
    }
    if (s === 'ratelimit') {
      const codes = [];
      for (let i = 0; i < 30; i++) {
        try {
          const r = await gateway.get('/api/v1/products/SKU123/stock');
          codes.push(r.status);
        } catch (e) { codes.push(e.response?.status || 0); }
      }
      return res.json({ ok: true, result: { codes, so429: codes.filter(c => c === 429).length } });
    }
    res.status(400).json({ error: 'Kich ban khong hop le' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.response?.data || err.message });
  }
});

// Nut "Replay DLQ"
app.post('/api/dlq/replay', async (req, res) => {
  try {
    const { data } = await gateway.post('/api/v1/admin/dlq/replay');
    res.json(data);
  } catch (err) {
    res.status(err.response?.status || 500).json({ ok: false, error: err.response?.data || err.message });
  }
});

// Chuyen doi du lieu POS cu bang AI qua Gateway (tang timeout len 65s cho Ollama)
app.post('/api/ai/mapping', async (req, res) => {
  try {
    const { data } = await gateway.post('/api/v1/ai/mapping', req.body, { timeout: 65000 });
    res.json(data);
  } catch (err) {
    const status = err.response?.status || 502;
    res.status(status).json(err.response?.data || {
      error: { code: 'AI_PROXY_ERROR', message: err.message }
    });
  }
});

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, '0.0.0.0', () => console.log(`[dashboard] dang chay o cong ${PORT}`));