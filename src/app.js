const express = require("express"); // Express framework'ünü import ediyoruz (server kurmak için)
const cors = require("cors"); // CORS: frontend (React Native vs) erişimine izin verir

const logger = require("./middleware/logger"); // Kendi yazdığımız request log middleware'i
const authRoutes = require("./routes/authRoutes");
const profileRoutes = require("./routes/profileRoutes");
const socialRoutes = require("./routes/socialRoutes");
const discoverRoutes = require("./routes/discoverRoutes");
const app = express(); // Express uygulamasını oluşturuyoruz

// ======================
// MIDDLEWARE (ARA KATMANLAR)
// ======================

// CORS middleware → farklı domain / frontend erişimlerini açar
app.use(cors());

// JSON body parser → gelen JSON request body'lerini okumamızı sağlar
app.use(express.json({ limit: "4mb" }));

// URL encoded parser → form data (x-www-form-urlencoded) verilerini okur
app.use(express.urlencoded({ extended: true }));

// Logger middleware → her request'i terminale yazar (GET /, POST /login vs.)
app.use(logger);

// Auth route'ları → /api/auth/register ve /api/auth/login
app.use("/api/auth", authRoutes);
// Bazı frontend / proxy yapılandırmaları /api önekini kırpar; yedek yol:
app.use("/auth", authRoutes);

// Profil modülü ayakta mı (token gerekmez; deploy / eski süreç kontrolü için)
app.get("/api/profile/health", (req, res) => {
  res.json({
    ok: true,
    service: "moodflix-profile",
    note: "GET /api/profile/me için Authorization: Bearer <token> gerekir.",
    paths: [
      "GET /api/profile/me",
      "PATCH /api/profile/me",
      "GET /api/profile/me/insights",
      "GET /api/profile/me/feed",
      "GET /api/profile/me/recommendations",
    ],
  });
});
app.get("/profile/health", (req, res) => {
  res.json({
    ok: true,
    service: "moodflix-profile",
    note: "GET /profile/me için Authorization: Bearer <token> gerekir.",
    paths: [
      "GET /profile/me",
      "PATCH /profile/me",
      "GET /profile/me/insights",
      "GET /profile/me/feed",
      "GET /profile/me/recommendations",
    ],
  });
});

// Profil + davranış + kişiselleştirilmiş feed (JWT gerekli)
app.use("/api/profile", profileRoutes);
app.use("/profile", profileRoutes);
app.use("/api/social", socialRoutes);
app.use("/social", socialRoutes);
app.use("/api/discover", discoverRoutes);
app.use("/discover", discoverRoutes);

// ======================
// TEST ROUTE (DENEME ENDPOINT)
// ======================

// Ana endpoint → API çalışıyor mu test ederiz
app.get("/", (req, res) => {
  res.json({
    message: "Moodflix API çalışıyor 🚀", // frontend'e dönen cevap
  });
});

app.use((req, res) => {
  res.status(404).json({
    message: "Bu endpoint yok.",
    method: req.method,
    path: req.originalUrl,
    hint:
      "Kayıt: POST /api/auth/register. Profil: GET /api/profile/me (Authorization: Bearer <token>).",
  });
});

// app.js'i dışarı açıyoruz (server.js bunu kullanacak)
module.exports = app;