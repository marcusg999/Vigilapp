"use server";

import { createClient } from "@/lib/supabase/server";
import { getBeing } from "@/lib/beings";

/** Permanently delete everything the signed-in user has exchanged with a being. */
export async function clearThread(beingId: string): Promise<{ ok: boolean }> {
  const being = getBeing(beingId);
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !being) return { ok: false };

  const { error } = await supabase
    .from("being_messages")
    .delete()
    .eq("user_id", user.id)
    .eq("being_id", being.id);
  if (error) console.error("[portal] clearing thread failed", error);
  return { ok: !error };
}
