# THƯ AI Online
Bản triển khai trực tuyến cho nhóm giáo viên, dùng Cloudflare Workers + D1 + R2 và OpenAI Responses API.

Đọc `README-TRIEN-KHAI.md` để triển khai từng bước. Cần thực hiện triển khai lần đầu trên một máy có Node.js; sau khi xuất bản, giáo viên chỉ cần mở đường link và đăng nhập.

Các tệp chính:
- `src/index.js`: API Worker, xác thực, AI, database và R2.
- `public/`: giao diện website.
- `migrations/0001_initial.sql`: cấu trúc D1.
- `wrangler.jsonc`: cấu hình Cloudflare.
