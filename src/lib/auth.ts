import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySession, type Role } from "./session-token";

export type CurrentUser = {
  user_id: string;
  email: string;
  full_name: string;
  role: Role;
};

export async function createSession(userId: string, role: Role) {
  const token = await signSession({ sub: userId, role });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function deleteSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Data Access Layer: the one place that turns the cookie into a user. Role is re-read from the DB. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const [user] = await db
    .select({
      user_id: schema.users.user_id,
      email: schema.users.email,
      full_name: schema.users.full_name,
      role: schema.users.role,
    })
    .from(schema.users)
    .where(eq(schema.users.user_id, session.sub))
    .limit(1);
  return user ?? null;
});

/** Redirects to /login (or home if the role is wrong). */
export async function requireUser(roles?: Role[], nextPath?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login");
  if (roles && !roles.includes(user.role)) redirect("/");
  return user;
}

/** The shop owned by the signed-in maker (multi-tenant scope for every dashboard query). */
export async function requireMakerShop() {
  const user = await requireUser(["maker"], "/dashboard");
  const [shop] = await db.select().from(schema.shops).where(eq(schema.shops.owner_user_id, user.user_id)).limit(1);
  if (!shop) redirect("/");
  return { user, shop };
}
