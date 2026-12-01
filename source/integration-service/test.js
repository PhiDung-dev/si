const api = require('./src/system-api');
process.env.TMS_URL = 'http://localhost:3002';
process.env.CRM_URL = 'http://localhost:3003';
process.env.PAYMENT_URL = 'http://localhost:3004';
(async () => {
console.log(await api.createShipment('ORD-TEST', 'Da Nang', []));
console.log(await api.addLoyaltyPoints('CUS-001', 100, 'ORD-TEST'));
console.log(await api.charge('ORD-TEST', 500000));
})();