import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { CARE_ADDENDUM, detectsDistress } from "@/lib/guardrails";
import { buildBeingPrompt, getBeing } from "@/lib/beings";
import { toApiMessages } from "@/lib/persona/prompt-builder";

// Node.js runtime: the Anthropic key is server-only (see app/api/chat).
export const runtime = "nodejs";

// Replies are short, but newer models think before they speak and that counts
// toward this limit, so leave room above what is actually said.
const MAX_TOKENS = 4096;
const MAX_MESSAGE_LENGTH = 4000;
// How much of the thread a being hears again each time.
const HISTORY_LIMIT = 40;

export async function POST(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  // Shares the per-user allowance with the echo's chat route.
  const limit = rateLimit(user.id, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "You're sending messages very quickly. Take a breath and try again in a moment." },
      { status: 429 },
    );
  }

  let body: { beingId?: unknown; message?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const being = typeof body.beingId === "string" ? getBeing(body.beingId) : undefined;
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!being || !message) {
    return NextResponse.json({ error: "Missing message" }, { status: 400 });
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      { error: "That's more than can be carried at once. Try a shorter message." },
      { status: 400 },
    );
  }

  // Persist the user's words first, so nothing is lost if the model call fails.
  const { error: insertError } = await supabase.from("being_messages").insert({
    user_id: user.id,
    being_id: being.id,
    role: "user",
    content: message,
  });
  if (insertError) {
    console.error("[portal] being_messages insert failed", insertError);
    return NextResponse.json(
      { error: "Your words couldn't be kept, so they weren't sent. Please try again." },
      { status: 503 },
    );
  }

  // The most recent turns, this message included, oldest first.
  const { data: recent, error: historyError } = await supabase
    .from("being_messages")
    .select("role, content")
    .eq("being_id", being.id)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);
  if (historyError || !recent) {
    console.error("[portal] being_messages read failed", historyError);
    return NextResponse.json(
      { error: `${being.name} is quiet just now. Please try again in a moment.` },
      { status: 503 },
    );
  }
  const history = recent.reverse();
  // The Messages API requires the first turn to be the user's.
  while (history[0]?.role === "assistant") history.shift();

  const distress = detectsDistress(message);
  let system = buildBeingPrompt(being);
  if (distress) system += CARE_ADDENDUM;

  let reply = "";
  try {
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const completion = await anthropic.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-opus-5",
      max_tokens: MAX_TOKENS,
      system,
      messages: toApiMessages(history),
    });
    reply = completion.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (!reply) throw new Error(`empty reply (${completion.stop_reason})`);
  } catch (err) {
    console.error("[portal] Anthropic call failed", err);
    return NextResponse.json(
      { error: `${being.name} is quiet just now. Please try again in a moment.`, distress },
      { status: 502 },
    );
  }

  const { error: replyError } = await supabase.from("being_messages").insert({
    user_id: user.id,
    being_id: being.id,
    role: "assistant",
    content: reply,
  });
  // The person still receives the reply; it just won't be there next time.
  if (replyError) console.error("[portal] saving reply failed", replyError);

  return NextResponse.json({ reply, distress });
}
