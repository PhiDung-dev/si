# Nhom XX - SE445 - Tich hop he thong ABC Retail
## Thanh vien
- Nguyen Phi Dung - 29211120245 - San pham, file CS04
- Nguyen Dang Huu - 29211280386 - RabbitMQ, DLQ, idempotency, file CS01
- Tran Cong Hau - 29211280386 - RabbitMQ, DLQ, idempotency
- Nguyen Tuan Anh - 29211124614 - Dashboard, AI mapper, file CS02
- Le Dinh Viet - 27211xxxxx - Kong, tai lieu, video, file CS02
- Pham Hoang Thien Bao
- Cai Van Khang
## Chay du an
1. Cai Docker Desktop, mo len, doi den khi bieu tuong het nhap nhay
2. cd source
3. docker compose up -d --build
4. Mo http://127.0.0.1:3000
Luu y Windows: dung 127.0.0.1 thay cho localhost.
## Cac cong
Dashboard 3000 | Gateway 8000 | RabbitMQ 15672 (guest/guest)
## Nam kich ban da lam
1. Dat hang - DA XONG
2. Rate limiting 429 - DA XONG
3. DLQ + idempotency - DA XONG
4. AI anh xa du lieu - DA XONG
5. Dong goi Docker - DA XONG
## Phan chua lam duoc
Kich ban 3, truong hop: Cùng Idempotency-Key nhưng nội dung đơn hàng khác