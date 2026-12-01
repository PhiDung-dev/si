// ============================================================
//  TANG 2 - PROCESS API
//  Day la noi chua LOGIC NGHIEP VU.
//  No goi nhieu System API o tang duoi de hoan thanh mot nghiep vu.
// ============================================================

const systemApi = require('../system-api');
const messaging = require('../messaging');
const crypto = require('crypto');

// Luu tam trong bo nho. TODO: chuyen sang PostgreSQL o CS03.
const orders = new Map();            // orderId -> don hang
const idempotencyKeys = new Map();   // key -> orderId

/**
 * Tra ton kho - luong DONG BO.
 * Khach dang doi nen phai tra ket qua ngay.
 */
async function checkStock(sku) {
  return systemApi.getStock(sku);
}

/**
 * Tao don hang - luong BAT DONG BO.
 *
 * Y tuong: kiem ton kho dong bo (nhanh), luu don, phat su kien,
 * roi TRA LOI KHACH NGAY. Cac viec con lai (tao van don, cong diem)
 * do consumer lam o phia sau.
 *
 * TODO: hoan thien ham nay - day la Scenario 1
 */
async function createOrder({ customerId, items, idempotencyKey, correlationId }) {
  // Buoc 1: chong trung - cung khoa thi tra lai don cu
  if (idempotencyKey && idempotencyKeys.has(idempotencyKey)) {
    const cu = orders.get(idempotencyKeys.get(idempotencyKey));
    if (cu) {
      console.log(`[orders] tra lai don cu ${cu.orderId}`);
      return cu;
    }
  }

  // Buoc 2: kiem ton kho DONG BO - khach dang doi nen phai tra loi ngay
  for (const it of items) {
    const kho = await systemApi.getStock(it.sku);
    if (kho.availableStock < it.quantity) {
      const e = new Error(`Khong du ton kho cho ${it.sku}`);
      e.code = 'INSUFFICIENT_STOCK';
      e.status = 409;
      e.details = { sku: it.sku, available: kho.availableStock, requested: it.quantity };
      throw e;
    }
    it.unitPrice = 150000; // TODO: lay gia that tu he thong gia
  }

  // Buoc 3: giu hang - LUU reservationId de con hoan tac
  const orderId = 'ORD-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  const reservations = [];
  for (const it of items) {
    reservations.push(await systemApi.reserveStock(it.sku, it.quantity, orderId));
  }

  // Buoc 4: luu don voi trang thai PROCESSING
  const totalAmount = items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  const order = {
    orderId,
    customerId,
    items,
    totalAmount,
    reservations,
    status: 'PROCESSING',
    createdAt: new Date().toISOString()
  };
  orders.set(orderId, order);
  if (idempotencyKey) idempotencyKeys.set(idempotencyKey, orderId);

  // Buoc 5: phat su kien roi TRA LOI NGAY - khong doi consumer lam xong
  await messaging.publish('order.created', {
    orderId,
    customerId,
    items,
    totalAmount,
    address: '123 Nguyen Van Linh, Da Nang'
  }, correlationId);

  return order;
}

function getOrder(orderId) {
  return orders.get(orderId) || null;
}

function updateStatus(orderId, status, extra = {}) {
  const o = orders.get(orderId);
  if (!o) return null;
  Object.assign(o, { status, updatedAt: new Date().toISOString() }, extra);
  return o;
}

function allOrders() {
  return [...orders.values()];
}

module.exports = { checkStock, createOrder, getOrder, updateStatus, allOrders };
