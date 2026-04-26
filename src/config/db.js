const mongoose = require("mongoose");

async function connectDB() {
  const { MONGODB_URI } = process.env;

  if (!MONGODB_URI) {
    console.log("MONGODB_URI tanımlı değil, DB bağlantısı atlandı");
    return;
  }

  await mongoose.connect(MONGODB_URI);
  console.log("MongoDB bağlantısı kuruldu");
}

module.exports = connectDB;
