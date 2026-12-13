require("dotenv").config();
const bcrypt = require("bcryptjs");
const { Store } = require("./db");

async function main() {
  const [emailInput, ...passwordParts] = process.argv.slice(2);
  const email = String(emailInput || "").trim().toLowerCase();
  const password = passwordParts.join(" ");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 72) {
    throw new Error("Хэрэглээ: npm run admin:create -- admin@trendy.mn 'дор хаяж 8 тэмдэгт нууц үг'");
  }
  const store = new Store();
  await store.init();
  const existing = await store.getUserByEmail(email);
  if (existing) throw new Error("Энэ имэйл аль хэдийн бүртгэлтэй байна. Өөр имэйл сонгоно уу.");
  const passwordHash = await bcrypt.hash(password, 12);
  await store.createUser({ name: "Trendy админ", email, passwordHash, role: "admin" });
  console.log(`Админ бүртгэл үүсгэлээ: ${email}`);
  await store.close();
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
