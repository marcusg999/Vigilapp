import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getBeing } from "@/lib/beings";
import { PortalRoom } from "@/components/portal/PortalRoom";

const SHOWN_TURNS = 100;

/** A meeting with one being, picking up the thread where it was left. */
export default async function BeingPage({ params }: { params: { being: string } }) {
  const being = getBeing(params.being);
  if (!being) notFound();

  const supabase = createClient();
  const { data, error } = await supabase
    .from("being_messages")
    .select("role, content")
    .eq("being_id", being.id)
    .order("created_at", { ascending: false })
    .limit(SHOWN_TURNS);

  if (error) {
    // Most likely the 0007 migration hasn't been applied to this database.
    console.error("[portal] loading thread failed (is 0007_being_messages applied?)", error);
    return (
      <p className="mx-auto max-w-measure py-16 text-center font-display text-2xl leading-snug text-pearl">
        The portal is closed just now. Please come back in a little while.
      </p>
    );
  }

  return <PortalRoom being={being} initialTurns={data.reverse()} />;
}
