const encoder = new TextEncoder();
const decoder = new TextDecoder();

const BASE_INSTRUCTIONS = `
Bạn là THƯ AI, trợ lý chuyên môn dành cho giáo viên tiểu học Việt Nam.
Nguyên tắc:
- Trả lời bằng tiếng Việt chuẩn, rõ ràng, có tính sư phạm và có thể áp dụng.
- Ưu tiên Chương trình GDPT 2018 và bối cảnh giáo dục tiểu học Việt Nam.
- Khi soạn kế hoạch bài dạy, nếu phù hợp hãy trình bày: I. Yêu cầu cần đạt (phẩm chất, năng lực chung, năng lực đặc thù); II. Đồ dùng dạy học; III. Hoạt động dạy học (Khởi động, Hình thành kiến thức, Luyện tập, Vận dụng, Củng cố).
- Nêu rõ hoạt động của giáo viên, hoạt động của học sinh, sản phẩm học tập và cách đánh giá.
- Không tự bịa số điều khoản, tên văn bản, nội dung sách, số liệu hoặc nguồn tham khảo. Nếu thiếu căn cứ, nói rõ cần đối chiếu văn bản gốc.
- Ưu tiên tài liệu người dùng tải lên nhưng phải phân biệt trích đoạn tài liệu với đề xuất chuyên môn.
- Với học sinh tiểu học, dùng nhiệm vụ ngắn, rõ, vừa sức và có ví dụ.
- Khi tạo đề, rà soát dữ kiện, phép tính, câu chữ, đáp án và mức độ nhận thức.
- Không khẳng định đã kiểm chứng văn bản pháp luật nếu chưa có nguồn.
- Không yêu cầu hoặc khuyến khích đưa dữ liệu định danh/nhạy cảm của học sinh vào hệ thống.
`;

const MODES = {
  chat: "Trao đổi như một đồng nghiệp chuyên môn thân thiện, trả lời đúng trọng tâm.",
  lesson: "Thiết kế kế hoạch bài dạy chất lượng, có mục tiêu, hoạt động GV/HS, sản phẩm, đánh giá và phân hóa.",
  assessment: "Xây dựng kiểm tra đánh giá; rà soát ma trận, mức độ, câu hỏi, đáp án và hướng dẫn chấm.",
  vietnamese: "Chuyên sâu Tiếng Việt tiểu học; chú ý chính tả, ngữ pháp, ngữ nghĩa, ngữ cảnh và năng lực ngôn ngữ.",
  math: "Chuyên sâu Toán tiểu học; kiểm tra từng phép tính, dữ kiện, đơn vị, đáp số và mức độ tư duy.",
  research: "Hỗ trợ nghiên cứu giáo dục; phân biệt bằng chứng và nhận định, không tạo nguồn tham khảo giả."
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      ...extraHeaders
    }
  });
}
function err(message, status = 400) { return json({ error: message }, status); }
function b64url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromB64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function randomId() { return crypto.randomUUID(); }
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function createToken(user, secret) {
  const header = b64url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64url(encoder.encode(JSON.stringify({
    sub: user.id, role: user.role, exp: Math.floor(Date.now() / 1000) + 7 * 86400
  })));
  const body = `${header}.${payload}`;
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(body));
  return `${body}.${b64url(new Uint8Array(signature))}`;
}
async function verifyToken(token, secret) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const body = `${parts[0]}.${parts[1]}`;
    const valid = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(parts[2]), encoder.encode(body));
    if (!valid) return null;
    const payload = JSON.parse(decoder.decode(fromB64url(parts[1])));
    if (!payload.sub || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}
function cookieValue(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  for (const part of cookie.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return "";
}
function authCookie(token) {
  return `thu_ai_token=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800`;
}
function clearAuthCookie() {
  return "thu_ai_token=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
}
async function currentUser(request, env) {
  const token = cookieValue(request, "thu_ai_token");
  if (!token || !env.JWT_SECRET) return null;
  const payload = await verifyToken(token, env.JWT_SECRET);
  if (!payload) return null;
  return await env.DB.prepare(
    "SELECT id,name,email,role,created_at FROM users WHERE id=?"
  ).bind(payload.sub).first();
}
async function requireUser(request, env) {
  const user = await currentUser(request, env);
  return user || null;
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" }, key, 256
  );
  return `pbkdf2$210000$${b64url(salt)}$${b64url(new Uint8Array(bits))}`;
}
async function verifyPassword(password, stored) {
  try {
    const [scheme, rounds, saltText, hashText] = stored.split("$");
    if (scheme !== "pbkdf2") return false;
    const salt = fromB64url(saltText);
    const expected = fromB64url(hashText);
    const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt, iterations: Number(rounds), hash: "SHA-256" }, key, 256
    ));
    if (bits.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ expected[i];
    return diff === 0;
  } catch { return false; }
}
function safeFileName(name) {
  return String(name || "tai-lieu").replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 140);
}
function normalizeText(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}
function tokenize(s) { return normalizeText(s).match(/[a-z0-9]{2,}/g) || []; }
function relevantChunks(docs, query) {
  const queryWords = new Set(tokenize(query));
  if (!queryWords.size) return [];
  const ranked = [];
  for (const doc of docs) {
    const text = String(doc.extracted_text || "");
    const size = 1600, overlap = 180;
    for (let i = 0; i < text.length; i += size - overlap) {
      const chunk = text.slice(i, i + size).trim();
      if (chunk.length < 60) continue;
      const words = new Set(tokenize(chunk));
      let hits = 0;
      for (const word of words) if (queryWords.has(word)) hits++;
      const score = hits / Math.sqrt(Math.max(1, words.size * queryWords.size));
      if (score > 0.025) ranked.push({ name: doc.original_name, text: chunk, score });
    }
  }
  return ranked.sort((a, b) => b.score - a.score).slice(0, 4);
}
function extractResponseText(data) {
  if (typeof data.output_text === "string") return data.output_text;
  const pieces = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) pieces.push(content.text);
    }
  }
  return pieces.join("\n").trim();
}
async function parseBody(request) {
  try { return await request.json(); } catch { return {}; }
}
function isAdmin(user) { return user?.role === "admin"; }

async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (path === "/api/health" && method === "GET") {
    return json({
      ok: true,
      app: env.APP_NAME || "THƯ AI",
      aiConfigured: Boolean(env.OPENAI_API_KEY),
      storage: "Cloudflare R2",
      database: "Cloudflare D1"
    });
  }

  if (path === "/api/auth/register" && method === "POST") {
    if (!env.SCHOOL_INVITE_CODE) return err("Quản trị viên chưa cấu hình mã tham gia trường.", 503);
    const body = await parseBody(request);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const invite = String(body.inviteCode || "");
    if (invite !== env.SCHOOL_INVITE_CODE) return err("Mã tham gia trường không chính xác.", 403);
    if (name.length < 2 || name.length > 80) return err("Họ tên cần từ 2 đến 80 ký tự.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err("Email chưa hợp lệ.");
    if (password.length < 10) return err("Mật khẩu cần ít nhất 10 ký tự.");
    const existing = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
    if (existing) return err("Email này đã được đăng ký.", 409);
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM users").first();
    const role = Number(count?.total || 0) === 0 ? "admin" : "teacher";
    const id = randomId();
    const passwordHash = await hashPassword(password);
    try {
      await env.DB.prepare(
        "INSERT INTO users(id,name,email,password_hash,role) VALUES(?,?,?,?,?)"
      ).bind(id, name, email, passwordHash, role).run();
    } catch (e) {
      return err("Không thể tạo tài khoản. Email có thể đã tồn tại.", 409);
    }
    const user = { id, name, email, role };
    const token = await createToken(user, env.JWT_SECRET);
    return json({ user }, 200, { "Set-Cookie": authCookie(token) });
  }

  if (path === "/api/auth/login" && method === "POST") {
    const body = await parseBody(request);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const row = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
    if (!row || !(await verifyPassword(password, row.password_hash))) return err("Email hoặc mật khẩu không chính xác.", 401);
    const user = { id: row.id, name: row.name, email: row.email, role: row.role };
    const token = await createToken(user, env.JWT_SECRET);
    return json({ user }, 200, { "Set-Cookie": authCookie(token) });
  }

  if (path === "/api/auth/logout" && method === "POST") {
    return json({ ok: true }, 200, { "Set-Cookie": clearAuthCookie() });
  }

  const user = await requireUser(request, env);
  if (!user) return err("Vui lòng đăng nhập hoặc đăng nhập lại.", 401);

  if (path === "/api/me" && method === "GET") return json({ user });

  if (path === "/api/me" && method === "PATCH") {
    const body = await parseBody(request);
    const name = String(body.name || "").trim();
    if (name.length < 2 || name.length > 80) return err("Họ tên cần từ 2 đến 80 ký tự.");
    await env.DB.prepare("UPDATE users SET name=? WHERE id=?").bind(name, user.id).run();
    return json({ user: { ...user, name } });
  }

  if (path === "/api/me/password" && method === "POST") {
    const body = await parseBody(request);
    const row = await env.DB.prepare("SELECT password_hash FROM users WHERE id=?").bind(user.id).first();
    if (!(await verifyPassword(String(body.currentPassword || ""), row.password_hash))) return err("Mật khẩu hiện tại không đúng.");
    const next = String(body.newPassword || "");
    if (next.length < 10) return err("Mật khẩu mới cần ít nhất 10 ký tự.");
    const hash = await hashPassword(next);
    await env.DB.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(hash, user.id).run();
    return json({ ok: true });
  }

  if (path === "/api/conversations" && method === "GET") {
    const result = await env.DB.prepare(`
      SELECT c.id,c.title,c.created_at,c.updated_at,
        (SELECT content FROM messages m WHERE m.conversation_id=c.id ORDER BY m.rowid DESC LIMIT 1) AS last_message
      FROM conversations c WHERE c.user_id=? ORDER BY c.updated_at DESC LIMIT 100
    `).bind(user.id).all();
    return json({ conversations: result.results || [] });
  }

  if (path === "/api/conversations" && method === "POST") {
    const id = randomId();
    await env.DB.prepare("INSERT INTO conversations(id,user_id,title) VALUES(?,?,'Cuộc trò chuyện mới')").bind(id, user.id).run();
    const conversation = await env.DB.prepare("SELECT * FROM conversations WHERE id=?").bind(id).first();
    return json({ conversation });
  }

  const conversationMatch = path.match(/^\/api\/conversations\/([a-f0-9-]+)(?:\/(messages))?$/i);
  if (conversationMatch) {
    const id = conversationMatch[1];
    const owned = await env.DB.prepare("SELECT id FROM conversations WHERE id=? AND user_id=?").bind(id, user.id).first();
    if (!owned) return err("Không tìm thấy hội thoại.", 404);
    if (method === "DELETE" && !conversationMatch[2]) {
      await env.DB.prepare("DELETE FROM conversations WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
    if (method === "GET" && conversationMatch[2] === "messages") {
      const rows = await env.DB.prepare(
        "SELECT id,role,content,mode,created_at FROM messages WHERE conversation_id=? ORDER BY rowid ASC LIMIT 300"
      ).bind(id).all();
      return json({ messages: rows.results || [] });
    }
  }

  if (path === "/api/chat" && method === "POST") {
    if (!env.OPENAI_API_KEY) return err("AI chưa được cấu hình. Quản trị viên cần thêm OPENAI_API_KEY trên Cloudflare.", 503);
    const body = await parseBody(request);
    const conversationId = String(body.conversationId || "");
    const message = String(body.message || "").trim();
    const mode = Object.hasOwn(MODES, body.mode) ? body.mode : "chat";
    if (!message || message.length > 16000) return err("Nội dung cần từ 1 đến 16.000 ký tự.");
    const conversation = await env.DB.prepare("SELECT id FROM conversations WHERE id=? AND user_id=?").bind(conversationId, user.id).first();
    if (!conversation) return err("Không tìm thấy hội thoại.", 404);
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id=?) AND role='user' AND created_at >= datetime('now','-1 minute')"
    ).bind(user.id).first();
    if (Number(recent?.n || 0) >= 20) return err("Bạn đã gửi nhiều yêu cầu trong một phút. Vui lòng chờ một chút.", 429);

    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM messages WHERE conversation_id=?").bind(conversationId).first();
    await env.DB.prepare("INSERT INTO messages(id,conversation_id,role,content,mode) VALUES(?,?,'user',?,?)")
      .bind(randomId(), conversationId, message, mode).run();
    if (Number(count?.n || 0) === 0) {
      const title = message.slice(0, 58) + (message.length > 58 ? "…" : "");
      await env.DB.prepare("UPDATE conversations SET title=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(title, conversationId).run();
    } else {
      await env.DB.prepare("UPDATE conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(conversationId).run();
    }

    const historyResult = await env.DB.prepare(
      "SELECT role,content FROM messages WHERE conversation_id=? ORDER BY rowid DESC LIMIT 14"
    ).bind(conversationId).all();
    const history = (historyResult.results || []).reverse().map(m => ({ role: m.role, content: m.content }));

    const docsResult = await env.DB.prepare(
      "SELECT original_name,extracted_text FROM documents WHERE user_id=? ORDER BY created_at DESC LIMIT 20"
    ).bind(user.id).all();
    const snippets = relevantChunks(docsResult.results || [], message);
    const knowledge = snippets.length
      ? "\n\nTRÍCH ĐOẠN TÀI LIỆU RIÊNG CỦA GIÁO VIÊN (chỉ dùng khi liên quan; nêu tên tài liệu khi viện dẫn):\n" +
        snippets.map((s, i) => `[Tài liệu ${i + 1}: ${s.name}]\n${s.text}`).join("\n\n")
      : "\n\nKhông tìm thấy đoạn phù hợp trong kho học liệu cá nhân. Không được giả vờ đã đọc tài liệu chưa có.";

    try {
      const aiResponse = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.OPENAI_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: env.OPENAI_MODEL || "gpt-6-sol",
          instructions: BASE_INSTRUCTIONS + "\n\n" + MODES[mode] + knowledge,
          input: history
        })
      });
      const aiData = await aiResponse.json();
      if (!aiResponse.ok) {
        console.error("OpenAI API error", aiResponse.status, aiData?.error?.message);
        return err("AI chưa phản hồi được. Quản trị viên hãy kiểm tra API key, quyền truy cập model và hạn mức API.", 502);
      }
      const answer = extractResponseText(aiData);
      if (!answer) return err("AI không trả về nội dung văn bản. Vui lòng thử lại.", 502);
      await env.DB.prepare("INSERT INTO messages(id,conversation_id,role,content,mode) VALUES(?,?,'assistant',?,?)")
        .bind(randomId(), conversationId, answer, mode).run();
      await env.DB.prepare("UPDATE conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(conversationId).run();
      return json({ answer, sources: [...new Set(snippets.map(s => s.name))], model: env.OPENAI_MODEL || "gpt-6-sol" });
    } catch (e) {
      console.error("Chat handler error", e);
      return err("Không kết nối được dịch vụ AI. Vui lòng thử lại sau.", 502);
    }
  }

  if (path === "/api/documents" && method === "GET") {
    const result = await env.DB.prepare(
      "SELECT id,original_name,mime_type,size_bytes,created_at,LENGTH(extracted_text) AS text_length FROM documents WHERE user_id=? ORDER BY created_at DESC"
    ).bind(user.id).all();
    return json({ documents: result.results || [] });
  }

  if (path === "/api/documents" && method === "POST") {
    let form;
    try { form = await request.formData(); } catch { return err("Dữ liệu tải lên không hợp lệ."); }
    const file = form.get("file");
    const extractedText = String(form.get("extractedText") || "").replace(/\u0000/g, "").trim().slice(0, 450000);
    if (!file || typeof file.arrayBuffer !== "function") return err("Vui lòng chọn tệp.");
    if (file.size > 15 * 1024 * 1024) return err("Tệp vượt quá giới hạn 15 MB.");
    const originalName = safeFileName(file.name);
    const ext = originalName.split(".").pop().toLowerCase();
    const allowed = ["pdf", "docx", "xlsx", "xls", "txt", "md", "csv"];
    if (!allowed.includes(ext)) return err("Chỉ hỗ trợ PDF, DOCX, XLSX, XLS, TXT, MD hoặc CSV.");
    if (extractedText.length < 20) return err("Không trích xuất được văn bản. Hãy thử tệp có văn bản chọn được hoặc chuyển nội dung sang TXT.");
    const id = randomId();
    const objectKey = `${user.id}/${id}/${originalName}`;
    try {
      await env.FILES.put(objectKey, await file.arrayBuffer(), {
        httpMetadata: { contentType: file.type || "application/octet-stream" },
        customMetadata: { owner: user.id, originalName }
      });
      await env.DB.prepare(
        "INSERT INTO documents(id,user_id,original_name,object_key,mime_type,size_bytes,extracted_text) VALUES(?,?,?,?,?,?,?)"
      ).bind(id, user.id, originalName, objectKey, file.type || "application/octet-stream", file.size, extractedText).run();
      return json({ document: { id, original_name: originalName, size_bytes: file.size, text_length: extractedText.length } });
    } catch (e) {
      await env.FILES.delete(objectKey);
      console.error("Upload error", e);
      return err("Không thể lưu tài liệu lên kho đám mây. Vui lòng thử lại.", 500);
    }
  }

  const documentMatch = path.match(/^\/api\/documents\/([a-f0-9-]+)(?:\/file)?$/i);
  if (documentMatch) {
    const id = documentMatch[1];
    const doc = await env.DB.prepare(
      "SELECT id,original_name,object_key,mime_type,size_bytes FROM documents WHERE id=? AND user_id=?"
    ).bind(id, user.id).first();
    if (!doc) return err("Không tìm thấy tài liệu.", 404);
    if (method === "DELETE" && !path.endsWith("/file")) {
      await env.FILES.delete(doc.object_key);
      await env.DB.prepare("DELETE FROM documents WHERE id=? AND user_id=?").bind(id, user.id).run();
      return json({ ok: true });
    }
    if (method === "GET" && path.endsWith("/file")) {
      const object = await env.FILES.get(doc.object_key);
      if (!object) return err("Tệp không còn trong kho lưu trữ.", 404);
      return new Response(object.body, {
        headers: {
          "Content-Type": doc.mime_type || "application/octet-stream",
          "Content-Length": String(doc.size_bytes),
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.original_name)}`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }
  }

  if (path === "/api/requests" && method === "GET") {
    const result = isAdmin(user)
      ? await env.DB.prepare(`
          SELECT r.*,u.name AS user_name,u.email AS user_email
          FROM support_requests r JOIN users u ON u.id=r.user_id
          ORDER BY r.updated_at DESC LIMIT 200
        `).all()
      : await env.DB.prepare("SELECT * FROM support_requests WHERE user_id=? ORDER BY updated_at DESC")
          .bind(user.id).all();
    return json({ requests: result.results || [] });
  }

  if (path === "/api/requests" && method === "POST") {
    const body = await parseBody(request);
    const title = String(body.title || "").trim();
    const category = String(body.category || "Chuyên môn").trim().slice(0, 60);
    const detail = String(body.detail || "").trim();
    if (title.length < 4 || detail.length < 10) return err("Tiêu đề cần ít nhất 4 ký tự và nội dung ít nhất 10 ký tự.");
    const id = randomId();
    await env.DB.prepare("INSERT INTO support_requests(id,user_id,title,category,detail) VALUES(?,?,?,?,?)")
      .bind(id, user.id, title, category, detail).run();
    const requestRow = await env.DB.prepare("SELECT * FROM support_requests WHERE id=?").bind(id).first();
    return json({ request: requestRow });
  }

  const requestMatch = path.match(/^\/api\/requests\/([a-f0-9-]+)$/i);
  if (requestMatch && method === "PATCH") {
    if (!isAdmin(user)) return err("Bạn không có quyền xử lý yêu cầu.", 403);
    const body = await parseBody(request);
    const status = String(body.status || "");
    const reply = String(body.admin_reply || "").slice(0, 5000);
    const allowed = ["Mới tiếp nhận", "Đang xử lý", "Chờ bổ sung thông tin", "Đã hoàn thành", "Không chấp thuận"];
    if (!allowed.includes(status)) return err("Trạng thái không hợp lệ.");
    const result = await env.DB.prepare(
      "UPDATE support_requests SET status=?,admin_reply=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
    ).bind(status, reply, requestMatch[1]).run();
    if (!result.meta?.changes) return err("Không tìm thấy yêu cầu.", 404);
    return json({ ok: true });
  }

  if (path === "/api/admin/stats" && method === "GET") {
    if (!isAdmin(user)) return err("Không có quyền quản trị.", 403);
    const [users, teachers, conversations, documents, requests, openRequests] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS n FROM users").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role='teacher'").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM conversations").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM documents").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM support_requests").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM support_requests WHERE status NOT IN ('Đã hoàn thành','Không chấp thuận')").first()
    ]);
    return json({
      users: users.n, teachers: teachers.n, conversations: conversations.n,
      documents: documents.n, requests: requests.n, openRequests: openRequests.n
    });
  }

  if (path === "/api/admin/users" && method === "GET") {
    if (!isAdmin(user)) return err("Không có quyền quản trị.", 403);
    const result = await env.DB.prepare("SELECT id,name,email,role,created_at FROM users ORDER BY created_at DESC LIMIT 500").all();
    return json({ users: result.results || [] });
  }

  const roleMatch = path.match(/^\/api\/admin\/users\/([a-f0-9-]+)\/role$/i);
  if (roleMatch && method === "PATCH") {
    if (!isAdmin(user)) return err("Không có quyền quản trị.", 403);
    const body = await parseBody(request);
    const role = body.role;
    if (!["teacher", "admin"].includes(role)) return err("Vai trò không hợp lệ.");
    if (roleMatch[1] === user.id && role !== "admin") return err("Không thể tự hạ quyền tài khoản quản trị đang đăng nhập.");
    const result = await env.DB.prepare("UPDATE users SET role=? WHERE id=?").bind(role, roleMatch[1]).run();
    if (!result.meta?.changes) return err("Không tìm thấy tài khoản.", 404);
    return json({ ok: true });
  }

  return err("Không tìm thấy chức năng API.", 404);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname.startsWith("/api/")) {
        return await handleApi(request, env);
      }
      return await env.ASSETS.fetch(request);
    } catch (error) {
      console.error("Unhandled Worker error:", error);
      return json({ error: "Hệ thống gặp lỗi. Vui lòng thử lại hoặc liên hệ quản trị viên." }, 500);
    }
  }
};
