/* THE TWO-ACCOUNT PRIVACY TEST
   node scripts/privacy-test.mjs

   Needs an EMPTY test account (it refuses one with anything in it) and a second
   account to play the stranger. The test account gets one made-up trip, closet
   item, garment and like, which are removed at the end. The second account only
   tries to look and to interfere; nothing of its own is read or changed.

   Run it after 006_trip_shares.sql, and again after any change to a policy.
   Passwords are typed here, not shown, and never stored. */
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const SECRET = "PRIVATE-NOTE-7391";
const TABLES = ["trips", "wardrobe_items", "garments", "liked", "taste_profile", "trip_shares"];
// The codes that mean "the database said no". Any other error, such as a lost
// connection, must not count as a pass.
const REFUSED = ["42501", "23503", "23514"];

/* owner, stranger: { db, id }. visitor: { db }, signed out. Returns the
   failures, so an empty list is a pass. */
export async function runPrivacyTest({ owner, stranger, visitor, log = console.log }) {
  const failures = [];
  const check = (name, ok, detail = "") => {
    log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || !detail ? "" : `  (${detail})`}`);
    if (!ok) failures.push(name);
  };
  const must = async (query, what) => {
    const { data, error } = await query;
    if (error) throw new Error(`${what}: ${error.message}`);
    return data;
  };
  // Blocked = refused outright, or quietly given nothing.
  const blocked = async (name, query) => {
    const { data, error } = await query;
    if (error) return check(name, REFUSED.includes(error.code), `unexpected error ${error.code || ""} ${error.message}`);
    check(name, data == null || data.length === 0, "it got through");
  };
  const refused = async (name, query) => {
    const { error } = await query;
    check(name, !!error && REFUSED.includes(error.code), error ? `unexpected error ${error.code || ""} ${error.message}` : "it was accepted");
  };
  const open = (who, token) => who.db.rpc("get_shared_trip", { share_token: token });

  if (owner.id === stranger.id) throw new Error("Those are the same account. Use two different ones.");
  const probe = await owner.db.from("trip_shares").select("token");
  if (probe.error) throw new Error(REFUSED.includes(probe.error.code) ? probe.error.message
    : `Couldn't read trip_shares. Has 006_trip_shares.sql been run? (${probe.error.message})`);
  for (const t of ["trips", "wardrobe_items", "garments", "liked"]) {
    if ((await must(owner.db.from(t).select("user_id").eq("user_id", owner.id), t)).length > 0)
      throw new Error(`The test account already has something in ${t}. Use an empty account, so nothing real is touched.`);
  }

  const mine = { user_id: owner.id };
  const trip = `t-privacy-${Date.now()}`;
  const share = { v: 1, title: "Test trip", month: "2027-07", nights: 5, places: ["Vienna"], items: [{ label: "Jeans", qty: 2 }] };
  const hadTaste = (await must(owner.db.from("taste_profile").select("user_id").eq("user_id", owner.id), "taste_profile")).length > 0;
  const profile = (await must(owner.db.from("profiles").select("closet_public").eq("id", owner.id), "profiles"))[0];
  try {
    await must(owner.db.from("trips").insert({ ...mine, client_id: trip, title: "Test trip", snapshot: { id: trip, trip: { notes: SECRET } } }), "add trip");
    await must(owner.db.from("wardrobe_items").insert({ ...mine, archetype_id: "w-tank", label: SECRET }), "add closet item");
    await must(owner.db.from("garments").insert({ ...mine, name: SECRET }), "add garment");
    await must(owner.db.from("liked").insert({ ...mine, product_id: "privacy-test", product: { title: SECRET } }), "add like");
    if (!hadTaste) await must(owner.db.from("taste_profile").insert(mine), "add taste");

    log("\nSharing works");
    await must(owner.db.from("trip_shares").insert({ ...mine, client_id: trip, payload: share }), "share trip");
    const token = (await must(owner.db.from("trip_shares").select("token").eq("client_id", trip), "read link"))[0]?.token;
    check("the database made a long, random link", /^[0-9a-f]{32}$/.test(token || ""));
    for (const [who, name] of [[visitor, "someone signed out"], [stranger, "another account"]]) {
      const { data, error } = await open(who, token);
      check(`${name} can open the exact link`, !error && data?.title === "Test trip", error?.message);
      check(`${name} gets only the trimmed copy`, !!data && Object.keys(data).sort().join() === Object.keys(share).sort().join() && !JSON.stringify(data).includes(SECRET) && !JSON.stringify(data).includes(owner.id));
    }

    log("\nNobody can look around");
    for (const [who, name] of [[visitor, "someone signed out"], [stranger, "another account"]]) {
      for (const bad of ["", "%", token.slice(0, 31), token.toUpperCase() === token ? "x" : token.toUpperCase()]) {
        const { data, error } = await open(who, bad);
        check(`${name}: a wrong link (${bad ? bad.length + " characters" : "empty"}) opens nothing`, !error && data == null, error?.message);
      }
      for (const t of TABLES) {
        // Prove there is something to find, or "found nothing" means nothing.
        const real = await must(owner.db.from(t).select("user_id").eq("user_id", owner.id), t);
        if (real.length === 0) check(`there is a ${t} row to look for`, false);
        await blocked(`${name} can't read ${t}`, who.db.from(t).select("user_id").eq("user_id", owner.id));
      }
      await blocked(`${name} can't read the profile or email`, who.db.from("profiles").select("email").eq("id", owner.id));
      if (who === visitor) await blocked("someone signed out can't list any shared trip", who.db.from("trip_shares").select("token"));
      else check("another account's list of links has none of these", !(await must(who.db.from("trip_shares").select("token"), "list links")).some((r) => r.token === token));
    }

    log("\nNobody can interfere");
    for (const [who, name] of [[visitor, "someone signed out"], [stranger, "another account"]]) {
      await blocked(`${name} can't change the shared copy`, who.db.from("trip_shares").update({ payload: { ...share, title: "Hacked" } }).eq("user_id", owner.id).select("user_id"));
      await blocked(`${name} can't turn the link off`, who.db.from("trip_shares").delete().eq("user_id", owner.id).select("user_id"));
      await blocked(`${name} can't change the trip`, who.db.from("trips").update({ title: "Hacked" }).eq("user_id", owner.id).select("user_id"));
      await refused(`${name} can't share in the owner's name`, who.db.from("trip_shares").insert({ ...mine, client_id: trip, payload: share }));
    }
    await refused("another account can't share a trip it doesn't have", stranger.db.from("trip_shares").insert({ user_id: stranger.id, client_id: trip, payload: share }));
    check("the shared copy is untouched", (await open(visitor, token)).data?.title === "Test trip");

    log("\nThe app can't publish the wrong thing by mistake");
    const save = (payload) => owner.db.from("trip_shares").update({ payload }).eq("client_id", trip);
    await refused("notes are refused", save({ ...share, notes: SECRET }));
    await refused("what someone owns is refused", save({ ...share, items: [{ label: "Jeans", have: 1 }] }));
    await refused("anything tucked inside an item is refused", save({ ...share, items: [{ label: { notes: SECRET } }] }));
    await refused("a whole trip is refused", save({ id: trip, trip: { notes: SECRET } }));
    await refused("the app can't choose the link", owner.db.from("trip_shares").update({ token: "easy" }).eq("client_id", trip));

    log("\nThe closet switch");
    await must(owner.db.from("profiles").update({ closet_public: true }).eq("id", owner.id), "make closet public");
    for (const [who, name] of [[visitor, "someone signed out"], [stranger, "another account"]])
      for (const t of ["wardrobe_items", "garments"])
        await blocked(`set to public, ${name} still can't read ${t}`, who.db.from(t).select("user_id").eq("user_id", owner.id));

    log("\nTurning it off");
    await must(owner.db.from("trip_shares").delete().eq("client_id", trip), "turn link off");
    const off = await open(visitor, token);
    check("the link stops working when it's turned off", !off.error && off.data == null);
    await must(owner.db.from("trip_shares").insert({ ...mine, client_id: trip, payload: share }), "share again");
    const next = (await must(owner.db.from("trip_shares").select("token").eq("client_id", trip), "read link"))[0]?.token;
    check("sharing again makes a new link", !!next && next !== token);
    await must(owner.db.from("trips").delete().eq("client_id", trip), "delete trip");
    const gone = await open(visitor, next);
    check("deleting the trip turns its link off", !gone.error && gone.data == null);
  } finally {
    const undo = [
      owner.db.from("trips").delete().eq("user_id", owner.id).eq("client_id", trip),
      owner.db.from("wardrobe_items").delete().eq("user_id", owner.id).eq("label", SECRET),
      owner.db.from("garments").delete().eq("user_id", owner.id).eq("name", SECRET),
      owner.db.from("liked").delete().eq("user_id", owner.id).eq("product_id", "privacy-test"),
      owner.db.from("profiles").update({ closet_public: !!profile?.closet_public }).eq("id", owner.id),
      ...(hadTaste ? [] : [owner.db.from("taste_profile").delete().eq("user_id", owner.id)]),
    ];
    for (const q of undo) { const { error } = await q; if (error) log(`  Couldn't clean up: ${error.message}`); }
  }
  return failures;
}

function ask(question, hidden = false) {
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write("\n"); done(answer.trim()); });
    if (hidden) rl._writeToOutput = () => {};
  });
}

async function main() {
  const env = Object.fromEntries(readFileSync(new URL("../.env", import.meta.url), "utf8").split("\n")
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*"?([^"\s]*)"?\s*$/)).filter(Boolean).map((m) => [m[1], m[2]]));
  const { createClient } = await import("@supabase/supabase-js");
  const client = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const signIn = async (who) => {
    console.log(`\n${who}`);
    const db = client();
    const { data, error } = await db.auth.signInWithPassword({ email: await ask("  Email: "), password: await ask("  Password (won't show as you type): ", true) });
    if (error) throw new Error(`Couldn't sign in: ${error.message}`);
    return { db, id: data.user.id };
  };
  const signedIn = [];
  try {
    signedIn.push(await signIn("1 of 2: the new, EMPTY test account"));
    signedIn.push(await signIn("2 of 2: your other account, playing the stranger"));
    const failures = await runPrivacyTest({ owner: signedIn[0], stranger: signedIn[1], visitor: { db: client() } });
    console.log(failures.length ? `\n${failures.length} FAILED. Don't build on this yet.` : "\nEverything passed. Shared trips are private except by link.");
    process.exitCode = failures.length ? 1 : 0;
  } finally {
    // "local" ends only this script's session, not the ones on your devices.
    for (const s of signedIn) await s.db.auth.signOut({ scope: "local" });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href)
  main().catch((e) => { console.error(`\nStopped: ${e.message}`); process.exitCode = 1; });
