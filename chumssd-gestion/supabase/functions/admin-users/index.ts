// Chumssd Gestion: account management (first admin, employees).
// Runs with the service role; every action except "bootstrap" requires an active admin.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // deno-lint-ignore no-explicit-any
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Requête invalide." }, 400); }
  const email = String(b.email || "").trim().toLowerCase();
  const password = String(b.password || "");
  const name = String(b.name || "").trim().slice(0, 120);
  const role = b.role === "admin" ? "admin" : "employee";
  const pwOk = (p: string) => p.length >= 8;

  const create = async (r: string) => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Adresse e-mail invalide." }, 400);
    if (!pwOk(password)) return json({ error: "Le mot de passe doit faire au moins 8 caractères." }, 400);
    const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
    if (error || !data.user) {
      const m = error?.message || "";
      return json({ error: /already|exists|registered/i.test(m) ? "Cette adresse e-mail a déjà un compte." : m || "Création impossible." }, 400);
    }
    const { error: e2 } = await sb.from("profiles").insert({ id: data.user.id, email, name, role: r });
    if (e2) { await sb.auth.admin.deleteUser(data.user.id); return json({ error: e2.message }, 500); }
    return json({ ok: true, id: data.user.id });
  };

  if (b.action === "bootstrap") {
    // The first admin can only be created with the shop's setup code (only its SHA-256 is stored).
    const { data: sec } = await sb.from("app_secrets").select("value").eq("key", "setup_code_sha256").maybeSingle();
    const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
    const hex = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
    if (!sec?.value || !code || hex !== sec.value) return json({ error: "Code d’installation incorrect." }, 403);
    const { count } = await sb.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin");
    if ((count ?? 0) > 0) return json({ error: "Un administrateur existe déjà. Connectez-vous." }, 403);
    return create("admin");
  }

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await sb.auth.getUser(token);
  if (!u?.user) return json({ error: "Session expirée. Reconnectez-vous." }, 401);
  const { data: me } = await sb.from("profiles").select("role,active").eq("id", u.user.id).maybeSingle();
  if (!me || me.role !== "admin" || !me.active) return json({ error: "Réservé à l’administrateur." }, 403);

  if (b.action === "create") return create(role);

  const id = String(b.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Compte introuvable." }, 400);
  const otherAdmins = async () => {
    const { count } = await sb.from("profiles").select("id", { count: "exact", head: true })
      .eq("role", "admin").eq("active", true).neq("id", id);
    return count ?? 0;
  };

  if (b.action === "update") {
    // deno-lint-ignore no-explicit-any
    const patch: any = {};
    if (typeof b.name === "string") patch.name = b.name.trim().slice(0, 120);
    if (b.role) patch.role = role;
    if (typeof b.active === "boolean") patch.active = b.active;
    if ((patch.role === "employee" || patch.active === false) && (await otherAdmins()) === 0)
      return json({ error: "Il faut garder au moins un administrateur actif." }, 400);
    if (b.password) {
      if (!pwOk(String(b.password))) return json({ error: "Le mot de passe doit faire au moins 8 caractères." }, 400);
      const { error } = await sb.auth.admin.updateUserById(id, { password: String(b.password) });
      if (error) return json({ error: error.message }, 400);
    }
    if (typeof patch.active === "boolean") {
      const { error } = await sb.auth.admin.updateUserById(id, { ban_duration: patch.active ? "none" : "876000h" });
      if (error) return json({ error: error.message }, 400);
    }
    if (Object.keys(patch).length) {
      const { error } = await sb.from("profiles").update(patch).eq("id", id);
      if (error) return json({ error: error.message }, 500);
    }
    return json({ ok: true });
  }

  if (b.action === "delete") {
    if (id === u.user.id) return json({ error: "Vous ne pouvez pas supprimer votre propre compte." }, 400);
    const { error } = await sb.auth.admin.deleteUser(id);
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }
  return json({ error: "Action inconnue." }, 400);
});
