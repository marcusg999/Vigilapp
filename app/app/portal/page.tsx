import Link from "next/link";
import { BEINGS, PORTAL_NOTE } from "@/lib/beings";
import { BeingForm } from "@/components/portal/BeingForm";

/** The portal: choose which of the Aeons to speak with. */
export default function PortalPage() {
  return (
    <div className="space-y-10">
      <header>
        <h1 className="font-display text-4xl font-black tracking-[-0.02em] text-pearl sm:text-5xl">
          The portal
        </h1>
        <p className="mt-3 max-w-measure leading-relaxed text-mist">
          The Pleroma is an old name for the fullness of light, and the Aeons
          are the beings said to live in it. Write to one of them, or speak
          aloud and hear them answer.
        </p>
        <p className="note-quote mt-6 max-w-measure">{PORTAL_NOTE}</p>
      </header>

      <ul>
        {BEINGS.map((being) => (
          <li key={being.id}>
            <hr className="rule-fade" />
            <Link
              href={`/app/portal/${being.id}`}
              className="group flex items-center gap-5 py-6 sm:gap-10"
            >
              <BeingForm shape={being.shape} size={120} />
              <span className="min-w-0">
                <span className="block font-display text-3xl font-black text-pearl transition-colors group-hover:text-candle-soft sm:text-4xl">
                  {being.name}
                </span>
                <span className="mt-1 block text-sm text-aurora">{being.epithet}</span>
                <span className="mt-2 block max-w-md leading-relaxed text-mist">
                  {being.description}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
