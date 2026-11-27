import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { getPinLookupHash, hashStaffPin } from "../src/lib/staff-pin";

function loadEnvFile() {
  if (process.env.DATABASE_URL) return;
  const envPath = resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return;

  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const rawValue = trimmed.slice(eqIndex + 1).trim();
    const unquoted = rawValue.replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = unquoted;
    }
  }
}

loadEnvFile();

const prisma = new PrismaClient();

const zones = [
  { name: "Salon", sortOrder: 1 },
  { name: "Bahçe", sortOrder: 2 },
  { name: "Teras", sortOrder: 3 },
];

const stations = [
  { name: "Sıcak Mutfak" },
  { name: "Soğuk Mutfak" },
  { name: "Bar" },
];

const categories = [
  { name: "Başlangıçlar", sortOrder: 1, stationName: "Sıcak Mutfak" },
  { name: "Ana Yemekler", sortOrder: 2, stationName: "Sıcak Mutfak" },
  { name: "Tatlılar", sortOrder: 3, stationName: "Soğuk Mutfak" },
  { name: "İçecekler", sortOrder: 4, stationName: "Bar" },
];

const menu = [
  {
    categoryName: "Başlangıçlar",
    items: [
      { name: "Mercimek Çorbası", description: "Geleneksel kırmızı mercimek çorbası", price: 85 },
      { name: "Paçanga Böreği", description: "Pastırma ve kaşarlı çıtır börek", price: 145 },
      { name: "Haydari", description: "Süzme yoğurt, dereotu ve sarımsak", price: 95 },
    ],
  },
  {
    categoryName: "Ana Yemekler",
    items: [
      { name: "Izgara Köfte", description: "Pilav ve mevsim salatası ile", price: 320 },
      { name: "Tavuk Şiş", description: "Izgara tavuk, bulgur pilavı ile", price: 285 },
      { name: "Etli Sac Kavurma", description: "Sebzeli dana eti, pilav ile", price: 390 },
    ],
  },
  {
    categoryName: "Tatlılar",
    items: [
      { name: "Künefe", description: "Sıcak tel kadayıf ve peynir", price: 165 },
      { name: "Sütlaç", description: "Fırında geleneksel sütlaç", price: 110 },
      { name: "Baklava", description: "Antep fıstıklı üç dilim baklava", price: 180 },
    ],
  },
  {
    categoryName: "İçecekler",
    items: [
      { name: "Ayran", description: "Geleneksel soğuk ayran", price: 45 },
      { name: "Türk Çayı", description: "İnce belli bardakta demlenmiş çay", price: 30 },
      { name: "Limonata", description: "Taze limonlu ev yapımı limonata", price: 65 },
    ],
  },
];

const modifierGroups = [
  {
    name: "Porsiyon Seçimi",
    isRequired: true,
    minSelect: 1,
    maxSelect: 1,
    options: [
      { name: "Normal", priceDelta: 0 },
      { name: "Büyük", priceDelta: 50 },
    ],
  },
  {
    name: "Pişirme / Ekstra",
    isRequired: false,
    minSelect: 0,
    maxSelect: 3,
    options: [
      { name: "Az Pişmiş", priceDelta: 0 },
      { name: "Orta", priceDelta: 0 },
      { name: "İyi Pişmiş", priceDelta: 0 },
      { name: "Ekstra Peynir", priceDelta: 25 },
      { name: "Ekstra Et", priceDelta: 60 },
    ],
  },
];

const sampleUsers = [
  { username: "garson", fullName: "Örnek Garson", role: "WAITER" as const, pin: "1111" },
  { username: "mutfak", fullName: "Örnek Mutfak", role: "KITCHEN" as const, pin: "2222" },
  { username: "kasiyer", fullName: "Örnek Kasiyer", role: "CASHIER" as const, pin: "3333" },
  { username: "yonetici", fullName: "Örnek Yönetici", role: "ADMIN" as const, pin: "9999" },
];

function getRequiredId(map: Map<string, string>, key: string, label: string): string {
  const id = map.get(key);
  if (!id) {
    throw new Error(`${label} kaydı bulunamadı: ${key}`);
  }
  return id;
}

async function ensureSampleUser(user: (typeof sampleUsers)[number]) {
  const pinLookupHash = getPinLookupHash(user.pin);
  const pinHash = hashStaffPin(user.pin);

  await prisma.staffUser.upsert({
    where: { username: user.username },
    update: {
      fullName: user.fullName,
      role: user.role,
      pinHash,
      pinLookupHash,
      isActive: true,
    },
    create: {
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      pinHash,
      pinLookupHash,
    },
  });
}

async function main() {
  const [initialTables, initialCategories, initialMenuItems] =
    await prisma.$transaction([
      prisma.table.count(),
      prisma.category.count(),
      prisma.menuItem.count(),
    ]);

  console.log(
    `POS seed başladı. Mevcut kayıtlar: ${initialTables} masa, ${initialCategories} kategori, ${initialMenuItems} ürün.`,
  );

  for (const zone of zones) {
    await prisma.zone.upsert({
      where: { name: zone.name },
      update: {},
      create: zone,
    });
  }

  for (const station of stations) {
    await prisma.kitchenStation.upsert({
      where: { name: station.name },
      update: {},
      create: station,
    });
  }

  const zonesByName = new Map(
    (await prisma.zone.findMany()).map((zone) => [zone.name, zone.id]),
  );

  const zoneForTable = (tableNumber: number) => {
    if (tableNumber <= 4) return getRequiredId(zonesByName, "Salon", "Bölge");
    if (tableNumber <= 7) return getRequiredId(zonesByName, "Bahçe", "Bölge");
    return getRequiredId(zonesByName, "Teras", "Bölge");
  };

  await prisma.table.createMany({
    data: Array.from({ length: 10 }, (_, index) => {
      const number = index + 1;
      return {
        number,
        capacity: 4,
        zoneId: zoneForTable(number),
        qrToken: randomBytes(32).toString("base64url"),
      };
    }),
    skipDuplicates: true,
  });

  const existingTables = await prisma.table.findMany({
    where: { number: { gte: 1, lte: 10 } },
    select: { id: true, number: true, zoneId: true },
  });

  for (const table of existingTables) {
    if (!table.zoneId) {
      await prisma.table.update({
        where: { id: table.id },
        data: { zoneId: zoneForTable(table.number) },
      });
    }
  }

  const stationsByName = new Map(
    (await prisma.kitchenStation.findMany()).map((station) => [
      station.name,
      station.id,
    ]),
  );

  await prisma.category.createMany({
    data: categories.map((category) => ({
      name: category.name,
      sortOrder: category.sortOrder,
      stationId: getRequiredId(stationsByName, category.stationName, "İstasyon"),
    })),
    skipDuplicates: true,
  });

  const existingCategories = await prisma.category.findMany({
    select: { id: true, name: true, stationId: true },
  });

  for (const category of categories) {
    const targetStationId = getRequiredId(stationsByName, category.stationName, "İstasyon");
    const matched = existingCategories.find((c) => c.name === category.name);
    if (matched && !matched.stationId) {
      await prisma.category.update({
        where: { id: matched.id },
        data: { stationId: targetStationId },
      });
    }
  }

  const categoryIds = new Map(
    (await prisma.category.findMany()).map((category) => [
      category.name,
      category.id,
    ]),
  );

  await prisma.menuItem.createMany({
    data: menu.flatMap((category) =>
      category.items.map((item) => ({
        ...item,
        categoryId: getRequiredId(categoryIds, category.categoryName, "Kategori"),
      })),
    ),
    skipDuplicates: true,
  });

  await prisma.modifierGroup.createMany({
    data: modifierGroups.map((group) => ({
      name: group.name,
      isRequired: group.isRequired,
      minSelect: group.minSelect,
      maxSelect: group.maxSelect,
    })),
    skipDuplicates: true,
  });

  const groupsByName = new Map(
    (await prisma.modifierGroup.findMany()).map((group) => [
      group.name,
      group.id,
    ]),
  );

  await prisma.modifierOption.createMany({
    data: modifierGroups.flatMap((group) =>
      group.options.map((option) => ({
        ...option,
        groupId: getRequiredId(groupsByName, group.name, "Opsiyon Grubu"),
      })),
    ),
    skipDuplicates: true,
  });

  const items = await prisma.menuItem.findMany({
    select: { id: true, name: true, category: { select: { name: true } } },
  });

  const portionGroupId = getRequiredId(groupsByName, "Porsiyon Seçimi", "Opsiyon Grubu");
  const cookingGroupId = getRequiredId(groupsByName, "Pişirme / Ekstra", "Opsiyon Grubu");

  await prisma.menuItemModifierGroup.createMany({
    data: items.flatMap((item) => [
      { menuItemId: item.id, modifierGroupId: portionGroupId, sortOrder: 1 },
      ...(item.category.name === "Ana Yemekler"
        ? [{ menuItemId: item.id, modifierGroupId: cookingGroupId, sortOrder: 2 }]
        : []),
    ]),
    skipDuplicates: true,
  });

  for (const user of sampleUsers) {
    await ensureSampleUser(user);
  }

  const adminUser = await prisma.staffUser.findUniqueOrThrow({
    where: { username: "yonetici" },
  });

  const openShift = await prisma.shift.findFirst({
    where: { status: "OPEN" },
  });

  if (!openShift) {
    await prisma.shift.create({
      data: {
        openedById: adminUser.id,
        openingCash: new Prisma.Decimal(0),
      },
    });
  }

  const [tableCount, categoryCount, menuItemCount] = await prisma.$transaction([
    prisma.table.count(),
    prisma.category.count(),
    prisma.menuItem.count(),
  ]);

  console.log(
    `POS seed tamamlandı. Toplam: ${tableCount} masa, ${categoryCount} kategori, ${menuItemCount} ürün.`,
  );
  console.log("Demo PIN Kodları -> Garson: 1111 | Mutfak: 2222 | Kasiyer: 3333 | Yönetici: 9999");
}

main()
  .catch(async (error: unknown) => {
    console.error("POS seed işlemi başarısız oldu:", error);
    await prisma.$disconnect();
    process.exit(1);
  })
  .then(async () => {
    await prisma.$disconnect();
  });