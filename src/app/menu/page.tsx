import { MenuClient } from "@/components/menu/MenuClient";

export default function MenuPage() {
  return <MenuClient isDevelopment={process.env.NODE_ENV !== "production"} />;
}
