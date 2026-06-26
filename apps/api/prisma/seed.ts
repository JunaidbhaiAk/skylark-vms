import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const SEED_USERS = [
  { username: "admin", password: "admin123" },
];

async function main() {
  for (const { username, password } of SEED_USERS) {
    const passwordHash = await Bun.password.hash(password, "bcrypt");
    await prisma.user.upsert({
      where: { username },
      update: {},
      create: { username, passwordHash },
    });
    console.log(`[seed] user "${username}" ready (password: ${password})`);
  }
}

main()
  .catch((err) => { console.error("[seed] failed:", err); process.exit(1); })
  .finally(() => prisma.$disconnect());
