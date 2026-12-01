// ============================================================
//  CAC CONSUMER - nghe su kien va lam viec cua minh
//  Chung chay SONG SONG, khong doi nhau.
// ============================================================

const systemApi = require('../system-api');
const orders = require('./orders');

const daXuLy = new Set(); // TODO CS03: chuyen sang bang processed_events

async function registerAll(messaging) {
  // --- Consumer 1: TMS tao van don ---
  await messaging.consume('tms.order-created', 'order.created', async (data, event) => {
    // Chong trung: TMS KHONG tu chong trung, nen phai chan o day
    const khoa = `tms:${event.eventId}`;
    if (daXuLy.has(khoa)) {
      console.log(`[tms] da xu ly ${event.eventId}, bo qua`);
      return;
    }

    const shipment = await systemApi.createShipment(
      data.orderId,
      data.address,
      data.items
    );

    daXuLy.add(khoa);
    orders.updateStatus(data.orderId, 'CONFIRMED', { shipmentId: shipment.shipmentId });
    console.log(`[tms] da tao van don ${shipment.shipmentId} cho ${data.orderId}`);
  });

  // --- Consumer 2: CRM cong diem ---
  await messaging.consume('crm.order-created', 'order.created', async (data, event) => {
    const khoa = `crm:${event.eventId}`;
    if (daXuLy.has(khoa)) {
      console.log(`[crm] da xu ly ${event.eventId}, bo qua`);
      return;
    }

    const points = Math.floor(data.totalAmount / 10000); // Quy doi 10.000d = 1 diem (doi ty le neu de bai yeu cau khac)
    const crmRes = await systemApi.addLoyaltyPoints(
      data.customerId,
      points,
      data.orderId
    );

    daXuLy.add(khoa);
    console.log(
      `[crm] da cong ${points} diem cho ${data.customerId} (tong: ${crmRes.totalPoints}, hang: ${crmRes.tier})`
    );
  });

  // --- Consumer 3: tuy chon - gui thong bao cho khach ---
  await messaging.consume('notify.order-created', 'order.created', async (data) => {
    console.log(`[notify] Da gui thong bao cho don ${data.orderId}`);
  });
}

module.exports = { registerAll };
