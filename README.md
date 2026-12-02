# World Map News

Bản đồ thế giới 2D hiển thị tin chính trị, kinh tế, xã hội theo từng quốc gia. Dữ liệu lấy từ [GDELT](https://www.gdeltproject.org/) (miễn phí, không cần key), cập nhật mỗi 15 phút.

## Tính năng
- Heatmap theo **số lượng tin** hoặc **sắc thái** (so với trung bình toàn cầu).
- Lọc theo danh mục (chính trị, kinh tế, xã hội) và thời gian (24 giờ, 3 ngày, 7 ngày). Có tìm kiếm từ khóa trong tiêu đề.
- Mỗi nước có các mục sau:
  - **tổng hợp nhanh**;
  - **tin nổi bật**, gom từ các bài cùng chủ đề và xếp theo số báo đưa tin;
  - từ khóa nổi bật;
  - biểu đồ xu hướng.
- **Sự kiện trực tiếp trên bản đồ:** icon đặt đúng thành phố hoặc vùng nơi sự kiện xảy ra. Có 7 loại: ⚔️ xung đột, ✊ biểu tình, 💣 khủng bố, 🌪️ thiên tai, 🚨 tai nạn, 🦠 dịch bệnh, 🗳️ bầu cử.
  - Kích thước icon theo số trang đưa tin.
  - Sự kiện nóng nhất trong 60 phút qua có vòng lan tỏa. Sự kiện vừa xuất hiện ở lần cập nhật mới nhất thì nảy lên.
  - Có nút bật/tắt từng loại và bảng "Trực tiếp" kèm đồng hồ đếm ngược tới lần cập nhật GDELT tiếp theo.
  - Bấm vào icon để mở nước đó và xem bài gốc.
  - Cách nhận diện: dựa trên theme của GDELT và mã sự kiện CAMEO của bộ dữ liệu **GDELT Events**, kèm điều kiện tiêu đề phải có từ khóa đúng loại sự kiện ([server/src/events.ts](server/src/events.ts)). Một điểm chỉ hiện khi có ít nhất 2 trang đưa tin.
  - Vị trí: với biểu tình (CAMEO 14x), xung đột (19x, 20x, ám sát) và đánh bom (183x), máy chủ tải thêm file Events cùng chu kỳ 15 phút và lấy **tọa độ nơi xảy ra** ([server/src/ingest/cameo.ts](server/src/ingest/cameo.ts)). Các loại còn lại, hoặc bài không có trong file Events, dùng địa danh được nhắc đầu tiên trong bài. Tooltip ghi rõ 📍 (nơi xảy ra) hay ≈ (ước lượng).
- **Báo Việt Nam** đọc qua RSS: VnExpress, Dân Trí, Tuổi Trẻ, Thanh Niên, ZNews, VietNamNet. Cập nhật mỗi 10 phút.
  - Tin trong nước gán cho Việt Nam. Tin thế giới gán theo tên nước tiếng Việt có trong tiêu đề và mô tả.
  - Hiện trong mục riêng "Báo Việt Nam" và không tính vào heatmap, để không làm lệch số liệu GDELT.
- Tóm tắt bằng AI là tùy chọn: chạy **trên máy bằng Ollama** (miễn phí, dữ liệu không rời máy) hoặc bằng Claude API.
  - Mỗi ý có link tới bài gốc.
  - Có thanh tiến độ khi đang tạo, có thể bấm hủy.
  - Bản tóm tắt cho một nước dùng cả tin quốc tế lẫn tin báo Việt.
- Góc trên bên phải có đồng hồ **% sử dụng GPU** theo thời gian thực, đọc qua `nvidia-smi`. Đồng hồ tự ẩn nếu máy không có GPU NVIDIA.
- Song ngữ Việt/Anh, có giao diện sáng và tối, có thanh tin chạy, tự làm mới.

## Chạy
Cần Node.js 22.5 trở lên.

> Trên Windows, nếu PowerShell báo "running scripts is disabled on this system", hãy gõ `npm.cmd` thay cho `npm` (ví dụ `npm.cmd run dev`). Trong cmd thì `npm` chạy bình thường.

```powershell
npm install
```

```powershell
npm run dev
```

Mở http://localhost:5173. Lần chạy đầu, máy chủ tải khoảng 24 giờ dữ liệu GDELT (96 file, mỗi file khoảng 2 MB), mất vài phút. Bản đồ tự hiện dữ liệu dần trong lúc tải.

Bản production chạy trên một cổng duy nhất (http://localhost:8787):

```powershell
npm run build; npm start
```

## Cấu hình (`.env`)
Sao chép `.env.example` thành `.env`:

| Biến | Ý nghĩa |
|---|---|
| `AI_PROVIDER` | `ollama` (AI trên máy) hoặc `anthropic` (Claude). Để trống: dùng Claude nếu có key, không thì Ollama. |
| `OLLAMA_URL` | Địa chỉ Ollama. Mặc định là `http://localhost:11434`. |
| `OLLAMA_MODEL` | Model local. Mặc định là `qwen3:14b` (khoảng 10 GB VRAM). Máy yếu hơn có thể dùng `qwen3:8b`. |
| `ANTHROPIC_API_KEY` | Key cho Claude API. Có tính phí theo lượt dùng. |
| `ANTHROPIC_MODEL` | Model Claude. Mặc định là `claude-opus-5-5`. |
| `BACKFILL_HOURS` | Số giờ dữ liệu tải lúc khởi động (1–168). Đặt `168` nếu muốn bộ lọc 7 ngày đầy đủ ngay. |
| `API_PORT` | Cổng backend. Mặc định là 8787. |
| `DATA_DIR` | Thư mục chứa cơ sở dữ liệu. Mặc định là `server/data`. |

Dữ liệu lưu ở `server/data/news.db` (SQLite). Bài cũ hơn 7 ngày tự xóa.

### Tóm tắt bằng AI chạy trên máy (Ollama)
1. Cài Ollama từ https://ollama.com/download (hoặc `winget install Ollama.Ollama`).
2. Tải model: `ollama pull qwen3:14b`.
3. Trong `.env` đặt `AI_PROVIDER=ollama`, rồi khởi động lại app.

Nút "Tạo tóm tắt AI" sẽ hiện tên model kèm chữ "chạy trên máy". Lần tóm tắt đầu tiên chậm hơn vì Ollama phải nạp model vào GPU; các lần sau model được giữ sẵn trong 30 phút.

## Bản online (miễn phí)
Bản online chạy trên [Hugging Face Spaces](https://huggingface.co/spaces) (gói miễn phí, Docker, xem [Dockerfile](Dockerfile)). Máy chủ không có GPU, nên đặt `AI_PROVIDER=browser`: **AI tóm tắt chạy trên GPU của chính người xem**, máy chủ chỉ gửi danh sách tiêu đề. Trang tự chọn cách chạy theo cấu hình máy ([web/src/localAi.ts](web/src/localAi.ts)):

1. **Ollama trên máy người xem** (nhanh nhất). Trang ưu tiên model đang nạp sẵn trên GPU, sau đó là model lớn nhất vừa với GPU. Muốn trang online gọi được Ollama, đặt biến môi trường cho Ollama rồi khởi động lại Ollama:
   ```powershell
   setx OLLAMA_ORIGINS "https://*.hf.space"
   ```
   Chrome và Edge có thể hỏi quyền "truy cập mạng cục bộ" lần đầu; hãy chọn Cho phép.
2. **Không có Ollama:** model Qwen3 chạy thẳng trong trình duyệt bằng **WebGPU** (Chrome/Edge bản mới). Cỡ model chọn theo GPU: 8B (~5,7 GB), 4B (~3,4 GB) hoặc 1.7B. Model chỉ tải về lần đầu và được trình duyệt lưu lại.

Người xem có thể đổi model trong ô chọn cạnh nút "Tạo tóm tắt AI".

### Triển khai
1. Tạo Space mới trên Hugging Face: SDK **Docker**, gói **CPU basic (free)**.
2. Tạo access token Hugging Face có quyền *write*.
3. Trong repo GitHub, vào Settings → Secrets and variables → Actions:
   - thêm **secret** `HF_TOKEN` (token ở bước 2);
   - thêm **variable** `HF_SPACE`, ví dụ `ten-ban/world-map-news`.
4. Mỗi lần đẩy lên nhánh `main`, workflow [deploy-hf.yml](.github/workflows/deploy-hf.yml) đồng bộ mã sang Space và Space tự build lại.

Gói miễn phí cho Space "ngủ" sau 48 giờ không có ai mở. Khi có người mở lại, máy chủ tải lại 24 giờ dữ liệu GDELT (vài phút).

## Cấu trúc
- `server/`: Express + `node:sqlite`.
  - `ingest/`: tải và parse GDELT GKG.
  - `aggregate.ts`: thống kê, gom cụm tin, từ khóa.
  - `summarize.ts`: gọi Ollama hoặc Claude, hoặc chỉ dựng prompt cho AI chạy trên trình duyệt.
  - `ingest/cameo.ts`: đọc GDELT Events (mã CAMEO) để lấy tọa độ nơi xảy ra sự kiện.
- `web/`: React + Vite + D3.
  - `components/WorldMap.tsx`: bản đồ phép chiếu Natural Earth, zoom/pan.
  - `components/Panel.tsx`: panel tin.
  - `styles.css`: token thiết kế.
  - `localAi.ts`, `llm.worker.ts`: AI chạy trên GPU của người xem (Ollama hoặc WebLLM/WebGPU).
- `docs/DESIGN.md`: các quyết định thiết kế lấy từ open-design.

## Giấy phép
[MIT](LICENSE). Dữ liệu tin tức thuộc [GDELT Project](https://www.gdeltproject.org/) và các báo gốc; ứng dụng chỉ hiện tiêu đề kèm link tới bài gốc.

## Lưu ý về dữ liệu
GDELT gán quốc gia theo **địa danh được nhắc trong bài**, nên một bài có thể thuộc nhiều nước. Tin của một nước có thể gồm cả bài chỉ nhắc thoáng qua nước đó. Để giảm bớt, bài có tên nước trong tiêu đề được ưu tiên khi xếp hạng. Chỉ lấy nguồn tiếng Anh của GDELT, nên tiêu đề gốc là tiếng Anh.
