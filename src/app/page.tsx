import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  AUTH_COOKIE_NAME,
  type AuthRole,
  getHomePathForRole,
  verifySessionToken,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;

  if (!token) {
    redirect("/login");
  }

  let destination: string | null = null;

  try {
    const verified = await verifySessionToken(token);
    if (verified) {
      const user = await prisma.staffUser.findUnique({
        where: { id: verified.userId },
        select: { role: true, isActive: true },
      });
      if (user && user.isActive) {
        destination = getHomePathForRole(user.role as AuthRole);
      }
    }
  } catch (error) {
    console.error("Ana sayfa oturum yönlendirmesi başarısız:", error);
  }

  redirect(destination ?? "/login");
}
