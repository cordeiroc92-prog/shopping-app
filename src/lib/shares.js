import { supabase } from "./supabase.js";

/* SHARED LINKS
   One row per shared trip: a trimmed copy (engine/share.js) and the token the
   database made for it. Owners reach their own rows; everyone else can only
   exchange one exact token for one copy, through get_shared_trip(). */

const FIELDS = "token, client_id, payload";

export async function fetchShares(userId) {
  if (!supabase || !userId) return [];
  const { data, error } = await supabase.from("trip_shares").select(FIELDS).eq("user_id", userId);
  if (error) throw error;
  return data || [];
}

// Changes a link that exists. Returns null if it's been turned off, perhaps on
// another device, and never turns it back on.
export async function updateShare(userId, clientId, payload) {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase.from("trip_shares").update({ payload })
    .eq("user_id", userId).eq("client_id", clientId).select(FIELDS);
  if (error) throw error;
  return data?.[0] ?? null;
}

// The trip must already be saved: the database only shares a trip it can see.
export async function createShare(userId, clientId, payload) {
  const existing = await updateShare(userId, clientId, payload);
  if (existing) return existing;
  const { data, error } = await supabase.from("trip_shares")
    .insert({ user_id: userId, client_id: clientId, payload }).select(FIELDS);
  if (error) throw error;
  return data[0];
}

export async function deleteShare(userId, clientId) {
  const { error } = await supabase.from("trip_shares").delete().eq("user_id", userId).eq("client_id", clientId);
  if (error) throw error;
}

// null when the link is wrong or turned off. Throws when it couldn't check, so
// a lost connection isn't reported as a dead link.
export async function openShare(token) {
  if (!supabase) throw new Error("not connected");
  const { data, error } = await supabase.rpc("get_shared_trip", { share_token: token });
  if (error) throw error;
  return data ?? null;
}
