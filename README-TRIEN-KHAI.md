# THƯ AI Online – Hướng dẫn triển khai Cloudflare

## Phương án
- Website + API: Cloudflare Workers (đường dẫn `*.workers.dev`).
- Cơ sở dữ liệu: Cloudflare D1.
- Tệp tải lên: Cloudflare R2 (bucket riêng, không public).
- AI: OpenAI Responses API, gọi từ Worker; API key không xuất hiện ở trình duyệt.

## Giá trị và giới hạn gói miễn phí
- Workers Free: 100.000 requests/ngày; CPU time 10 ms cho mỗi lần gọi Worker.
- D1 Free: 5 triệu rows read/ngày, 100.000 rows written/ngày; tối đa 500 MB cho một database và 5 GB tổng dung lượng tài khoản.
- R2 Free: 10 GB-tháng, 1 triệu Class A operations và 10 triệu Class B operations/tháng; egress Internet miễn phí theo điều kiện gói.
- Các hạn mức và điều khoản có thể thay đổi. Kiểm tra trang giá chính thức trước khi mở rộng cho toàn trường.
- OpenAI API tính phí riêng theo model và số token; không nằm trong gói miễn phí Cloudflare và không được bao gồm tự động trong ChatGPT Plus.

## Cách 1 – Triển khai bằng trình duyệt, không cần cài Node.js trên máy cô
Đây là cách phù hợp nếu cô không muốn cài phần mềm lập trình trên máy tính. Cloudflare sẽ tự chạy lệnh cài thư viện và triển khai khi kết nối GitHub.

### Bước 1. Tạo tài khoản
1. Tạo tài khoản Cloudflare: https://dash.cloudflare.com/sign-up
2. Tạo tài khoản GitHub: https://github.com/signup
3. Tạo OpenAI API key: https://platform.openai.com/api-keys

### Bước 2. Đưa mã nguồn lên GitHub bằng trình duyệt
1. Tải và giải nén `THU_AI_Online_Cloudflare.zip` bằng chức năng có sẵn của Windows.
2. Trong GitHub, chọn New repository.
3. Đặt tên repository: `thu-ai-online`, chọn Private, rồi Create repository.
4. Chọn Add file > Upload files.
5. Tải toàn bộ tệp và thư mục dự án lên, giữ nguyên cấu trúc: `src`, `public`, `migrations`, `package.json`, `wrangler.jsonc`.
6. Commit changes.

Nếu trang tải tệp không giữ được thư mục con khi kéo thả, tạo lần lượt các thư mục `src`, `public`, `migrations` trên GitHub rồi tải từng tệp vào đúng thư mục.

### Bước 3. Tạo D1 database trong Cloudflare
1. Đăng nhập Cloudflare Dashboard.
2. Mở Storage & databases > D1 SQL Database.
3. Chọn Create database, đặt tên `thu-ai-db`.
4. Mở database vừa tạo, sao chép Database ID.
5. Quay lại GitHub, mở `wrangler.jsonc`, chọn Edit.
6. Thay `DAN_DATABASE_ID_VAO_DAY` bằng Database ID thật.
7. Commit changes.

### Bước 4. Tạo bảng dữ liệu
1. Trong D1 database, mở tab Console/SQL.
2. Mở tệp `migrations/0001_initial.sql` trong repository GitHub.
3. Sao chép toàn bộ nội dung SQL.
4. Dán vào D1 SQL Console và bấm Run.
5. Xác nhận các bảng `users`, `conversations`, `messages`, `documents`, `support_requests` đã xuất hiện.

### Bước 5. Tạo kho tài liệu R2
1. Trong Cloudflare Dashboard, mở R2 Object Storage.
2. Chọn Create bucket.
3. Đặt tên chính xác `thu-ai-files`.
4. Không bật Public Development URL và không công khai bucket. Ứng dụng truy cập tệp qua Worker sau khi kiểm tra quyền sở hữu.

### Bước 6. Kết nối GitHub với Cloudflare Workers
1. Mở Workers & Pages trong Cloudflare.
2. Chọn Create application > Import a repository (GitHub).
3. Cấp quyền cho Cloudflare truy cập repository `thu-ai-online`.
4. Chọn repository vừa tạo.
5. Đặt Worker name chính xác là `thu-ai-giao-vien` (phải khớp `name` trong `wrangler.jsonc`).
6. Chọn Save and Deploy. Cloudflare Workers Builds sẽ tự chạy `npx wrangler deploy` theo cấu hình.
7. Nếu giao diện hỏi Build command, có thể để trống; Deploy command dùng `npx wrangler deploy`.

### Bước 7. Gắn D1 và R2 vào Worker
Mở Worker > Settings > Bindings và kiểm tra:
- D1 database binding: Variable name `DB`, database `thu-ai-db`.
- R2 bucket binding: Variable name `FILES`, bucket `thu-ai-files`.
- Static assets binding: `ASSETS`, thư mục `public`.

Các binding trong `wrangler.jsonc` là cấu hình nguồn. Nếu Cloudflare Dashboard yêu cầu tạo binding thủ công, phải dùng đúng tên biến trên.

### Bước 8. Thêm Secrets
Trong Worker > Settings > Variables and Secrets, thêm ba giá trị dạng Secret:
- `JWT_SECRET`: chuỗi ngẫu nhiên dài, tối thiểu 32 ký tự.
- `SCHOOL_INVITE_CODE`: mã tham gia riêng của trường, ví dụ một chuỗi ngẫu nhiên dài.
- `OPENAI_API_KEY`: API key lấy từ OpenAI Platform.

Có thể thêm `OPENAI_MODEL` dạng Text với giá trị `gpt-6-sol` nếu muốn ghi đè cấu hình mặc định. Sau khi lưu Secrets, chạy Redeploy nếu Cloudflare yêu cầu.

### Bước 9. Mở website
Cloudflare sẽ cấp URL dạng:
`https://thu-ai-giao-vien.<ten-tai-khoan>.workers.dev`

Đây chỉ là ví dụ về định dạng. URL chính xác sẽ xuất hiện trong Cloudflare Dashboard sau khi deploy thành công.

### Bước 10. Tạo tài khoản
1. Người được nhà trường phân công quản trị mở website trước tiên.
2. Chọn “Tham gia trường”, nhập thông tin và mã `SCHOOL_INVITE_CODE`.
3. Tài khoản đầu tiên được tự động cấp vai trò Quản trị viên.
4. Giáo viên khác đăng ký bằng mã tham gia; các tài khoản tiếp theo mặc định là Giáo viên.
5. Quản trị viên vào “Quản trị hệ thống” để theo dõi tài khoản và yêu cầu hỗ trợ.

Không gửi mã tham gia công khai. Nếu người khác đăng ký trước tài khoản quản trị đầu tiên, tài khoản đó sẽ nhận quyền quản trị. Vì vậy, chỉ người được phân công mới được thực hiện bước đăng ký đầu tiên.

## Cách 2 – Triển khai bằng lệnh
Nếu có người phụ trách kỹ thuật, họ có thể cài Node.js LTS, chạy `npm install`, `npx wrangler login`, tạo D1/R2, chạy migration và `npx wrangler deploy`. Đây là cách phù hợp để kiểm thử, cập nhật và quản lý mã nguồn thuận tiện hơn.

## Kiểm tra sau khi triển khai
Mở `https://<worker-url>/api/health`. Kết quả cần có:
- `ok: true`
- `aiConfigured: true`
- `storage: Cloudflare R2`
- `database: Cloudflare D1`

Sau đó kiểm tra lần lượt: đăng nhập, tạo chat, tải DOCX/PDF/TXT/XLSX, tải lại và xóa tệp, gửi yêu cầu hỗ trợ, phân quyền quản trị.

## Bảo mật và giới hạn
- Đây là bản thí điểm cho nhóm giáo viên, chưa phải hệ thống hồ sơ học sinh hoặc nền tảng chính thức đã kiểm thử an ninh độc lập.
- Không tải lên hồ sơ học sinh có thông tin định danh, sức khỏe, hoàn cảnh gia đình hoặc dữ liệu nhạy cảm nếu chưa được nhà trường phê duyệt và có căn cứ xử lý phù hợp.
- Nội dung câu hỏi và đoạn tài liệu được chọn có thể được gửi đến OpenAI để tạo câu trả lời. Nhà trường cần xem xét chính sách dữ liệu của nhà cung cấp và quy định nội bộ.
- Tệp gốc lưu trong R2 riêng tư; D1 lưu dữ liệu tài khoản, hội thoại, metadata và văn bản trích xuất.
- Không chia sẻ `JWT_SECRET`, `SCHOOL_INVITE_CODE`, `OPENAI_API_KEY`.
- Thiết lập giới hạn ngân sách và theo dõi Usage/Billing cho OpenAI API.
- Khi vượt hạn mức Cloudflare Free, các thao tác có thể tạm bị từ chối cho đến khi hạn mức reset hoặc nâng cấp.
- Nên sao lưu dữ liệu định kỳ và thử khôi phục trước khi mở rộng sử dụng.

## Hỗ trợ tài liệu
Trình duyệt trích xuất văn bản từ DOCX, PDF có lớp text, XLS/XLSX, TXT, MD, CSV trước khi lưu văn bản trích xuất vào D1. Tệp gốc được lưu trong R2. PDF scan cần OCR trước; bảng tính hoặc tài liệu có bố cục phức tạp cần kiểm tra nội dung trích xuất.

## Ghi chú kỹ thuật
- Mật khẩu được băm bằng PBKDF2-WebCrypto; phiên đăng nhập dùng JWT trong cookie HttpOnly/Secure/SameSite.
- Các truy vấn dữ liệu và tải tệp đều kiểm tra user_id sở hữu.
- Bucket R2 không public.
- Mô hình mặc định là `gpt-6-sol`; đổi trong `wrangler.jsonc` hoặc biến môi trường nếu tài khoản API không có quyền model đó.
