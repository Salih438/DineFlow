import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lokanta | QR Menü",
  description: "Özenle hazırlanan lezzetleri keşfedin ve masanızdan sipariş verin.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}