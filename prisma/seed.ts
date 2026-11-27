import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const menu = [
  {
    name: "Başlangıçlar",
    sortOrder: 1,
    items: [
      { name: "Mercimek Çorbası", description: "Geleneksel kırmızı mercimek çorbası", price: 85 },
      { name: "Paçanga Böreği", description: "Pastırma ve kaşarlı çıtır börek", price: 145 },
      { name: "Haydari", description: "Süzme yoğurt, dereotu ve sarımsak", price: 95 },
    ],
  },
  {
    name: "Ana Yemekler",
    sortOrder: 2,
    items: [
      { name: "Izgara Köfte", description: "Pilav ve mevsim salatası ile", price: 320 },
      { name: "Tavuk Şiş", description: "Izgara tavuk, bulgur pilavı ile", price: 285 },
      { name: "Etli Sac Kavurma", description: "Sebzeli dana eti, pilav ile", price: 390 },
    ],
  },
  {
    name: "Tatlılar",
    sortOrder: 3,
    items: [
      { name: "Künefe", description: "Sıcak tel kadayıf ve peynir", price: 165 },
      { name: "Sütlaç", description: "Fırında geleneksel sütlaç", price: 110 },
      { name: "Baklava", description: "Antep fıstıklı üç dilim baklava", price: 180 },
    ],
  },
  {
    name: "İçecekler",
    sortOrder: 4,
    items: [
      { name: "Ayran", description: "Geleneksel soğuk ayran", price: 45 },
      { name: "Türk Çayı", description: "İnce belli bardakta demlenmiş çay", price: 30 },
      { name: "Limonata", description: "Taze limonlu ev yapımı limonata", price: 65 },
    ],
  },
];

async function main() {
  for (let number = 1; number <= 10; number += 1) {
    await prisma.table.upsert({
      where: { number },
      update: {},
      create: { number },
    });
  }

  for (const categoryData of menu) {
    const category = await prisma.category.upsert({
      where: { name: categoryData.name },
      update: { sortOrder: categoryData.sortOrder },
      create: {
        name: categoryData.name,
        sortOrder: categoryData.sortOrder,
      },
    });

    for (const item of categoryData.items) {
      await prisma.menuItem.upsert({
        where: {
          categoryId_name: {
            categoryId: category.id,
            name: item.name,
          },
        },
        update: {
          description: item.description,
          price: item.price,
          isAvailable: true,
        },
        create: {
          ...item,
          categoryId: category.id,
        },
      });
    }
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exitCode = 1;
  });
