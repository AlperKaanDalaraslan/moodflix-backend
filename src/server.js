require("dotenv").config();

const app = require("./app");
const connectDB = require("./config/db");

const PORT = Number(process.env.PORT) || 3001;

async function start() {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`Sunucu http://localhost:${PORT} adresinde çalışıyor`);
    console.log(`Doğrulama: GET http://localhost:${PORT}/api/auth/health`);
    console.log(`Kayıt: POST http://localhost:${PORT}/api/auth/register`);
    console.log(`Profil: GET http://localhost:${PORT}/api/profile/me (Bearer token)`);
  });
}

start().catch((err) => {
  console.error("Sunucu başlatılamadı:", err);
  process.exit(1);
});
