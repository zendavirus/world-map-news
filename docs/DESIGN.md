# Ghi chú thiết kế

Phần thiết kế dựa trên các skill trong [nexu-io/open-design](https://github.com/nexu-io/open-design). Các skill này chỉ được đọc để lấy hướng dẫn, không cài `od` hay MCP.

## Nguồn tham khảo
- `skills/frontend-design`: chọn một hướng thẩm mỹ rõ ràng ("dense operational", kiểu phòng tình hình) và giữ nhất quán.
  - Tránh gradient tím-xanh, glass card và bo góc quá tay.
  - Làm đủ các trạng thái: đang tải, rỗng, lỗi.
  - Có focus hiển thị rõ, toàn bộ token đặt trong CSS variables.
- `design-templates/dashboard`: thanh công cụ dính trên cùng, vùng chính cuộn riêng, hàng KPI ở trên rồi tới biểu đồ chính. Màu nhấn dùng tối đa hai chỗ: nước đang chọn và nút chính.
- `skills/data-report`: KPI hiển thị dạng "giá trị + nhãn + xu hướng nhỏ". Mọi biểu đồ có chiều cao cố định và vẽ từ dữ liệu thật.
- `design-systems/linear-app/DESIGN.md`: token cho nền tối.
  - Nền: canvas `#08090a`, panel `#0f1011`, elevated `#191a1b`.
  - Chữ: `#f7f8f8` / `#d0d6e0` / `#8a8f98`.
  - Viền: `rgba(255,255,255,0.08)`.
  - Màu nhấn: `#7170ff`.
  - Bo góc 4/6/8/12px. Font Inter với `cv01`, `ss03`.

## Màu dữ liệu (skill `dataviz`)
- **Số lượng tin:** thang tuần tự một sắc xanh, dùng log scale.
  - Nền tối đi từ `#0d366b` tới `#cde2fb`; nền sáng đảo chiều.
  - Giá trị thấp chìm về màu nền.
- **Sắc thái:** thang phân kỳ đỏ ↔ xanh với điểm giữa xám trung tính.
  - Nền tối: `#e66767` / `#383835` / `#3987e5`.
  - Nền sáng: `#d03b3b` / `#f0efec` / `#2a78d6`.
  - Tâm thang đặt ở trung bình toàn cầu. Biên độ lấy theo phân vị 90 của độ lệch.
- **Không có dữ liệu:** dùng vân sọc 45°, để không bị lẫn với giá trị thấp. Ở chế độ sắc thái, nước có dưới 5 bài cũng được coi là không có dữ liệu.
- Sắc thái không bao giờ chỉ thể hiện bằng màu: luôn có nhãn đi kèm (Tiêu cực, Trung tính, Tích cực) cùng chấm màu.
