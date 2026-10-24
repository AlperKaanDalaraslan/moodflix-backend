/**
 * Deneme kullanıcısı oluşturur veya şifresini sıfırlar.
 * Kullanım: node scripts/seed-demo-user.js
 */
require('dotenv').config();
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');

const User = require('../src/models/User');

const DEMO = {
  username: 'deneme',
  email: 'deneme@test.com',
  password: 'deneme123',
  name: 'Deneme Kullanıcı',
};

async function main() {
  const {MONGODB_URI} = process.env;
  if (!MONGODB_URI) {
    console.error('MONGODB_URI .env içinde tanımlı değil.');
    process.exit(1);
  }

  await mongoose.connect(MONGODB_URI);

  const hashed = await bcrypt.hash(DEMO.password, 10);
  const existing = await User.findOne({
    $or: [{email: DEMO.email}, {username: DEMO.username}],
  }).select('+password');

  if (existing) {
    existing.password = hashed;
    existing.username = DEMO.username;
    existing.email = DEMO.email;
    if (!existing.name) {
      existing.name = DEMO.name;
    }
    await existing.save();
    console.log('Mevcut kullanıcı bulundu — şifre sıfırlandı.');
  } else {
    await User.create({
      username: DEMO.username,
      email: DEMO.email,
      password: hashed,
      name: DEMO.name,
    });
    console.log('Deneme kullanıcısı oluşturuldu.');
  }

  console.log('');
  console.log('Giriş bilgileri:');
  console.log(`  Kullanıcı adı: ${DEMO.username}`);
  console.log(`  E-posta:       ${DEMO.email}`);
  console.log(`  Şifre:         ${DEMO.password}`);

  await mongoose.disconnect();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
