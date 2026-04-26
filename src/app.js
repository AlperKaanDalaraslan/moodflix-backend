const express = require("express"); // Express framework'ünü import ediyoruz (server kurmak için)
const cors = require("cors"); // CORS: frontend (React Native vs) erişimine izin verir

const logger = require("./middleware/logger"); // Kendi yazdığımız request log middleware'i
const app = express(); // Express uygulamasını oluşturuyoruz

// ======================
// MIDDLEWARE (ARA KATMANLAR)
// ======================

// CORS middleware → farklı domain / frontend erişimlerini açar
app.use(cors());

// JSON body parser → gelen JSON request body'lerini okumamızı sağlar
app.use(express.json());

// URL encoded parser → form data (x-www-form-urlencoded) verilerini okur
app.use(express.urlencoded({ extended: true }));

// Logger middleware → her request'i terminale yazar (GET /, POST /login vs.)
app.use(logger);

// ======================
// TEST ROUTE (DENEME ENDPOINT)
// ======================

// Ana endpoint → API çalışıyor mu test ederiz
app.get("/", (req, res) => {
  res.json({
    message: "Moodflix API çalışıyor 🚀", // frontend'e dönen cevap
  });
});

// app.js'i dışarı açıyoruz (server.js bunu kullanacak)
module.exports = app;