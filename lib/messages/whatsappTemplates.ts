import type { CandidateMessageItem } from "@/apis/candidateMessages.api";

/**
 * The WhatsApp templates the backend sends through respond.io (app/services/candidate_messages.py).
 * Meta approves each template word for word, so only the six values can change per passenger.
 * Keep this text in step with the backend; if the approved template changes there, change it here.
 */
const BODIES: Record<string, string> = {
  English: "Hello {{1}},\n\nYour transportation has been confirmed.\n\n"
    + "Date: {{2}}\nPickup Time: {{3}}\nPickup Location: {{4}}\nDestination: {{5}}\nDriver: {{6}}\n\n"
    + "If you need any assistance or have any questions regarding your transportation, please reply to this message and a member of our team will be happy to assist you.\n\nThank you,\nAlliance",
  "Français": "Bonjour {{1}},\n\nVotre transport a été confirmé.\n\n"
    + "Date : {{2}}\nHeure de prise en charge : {{3}}\nLieu de prise en charge : {{4}}\nDestination : {{5}}\nChauffeur : {{6}}\n\n"
    + "Si vous avez besoin d’assistance, si vous avez des questions ou si vous devez apporter des modifications à votre transport, veuillez répondre directement à ce message. Un membre de notre équipe se fera un plaisir de vous aider.\n\nMerci,\nAlliance",
};

export type MessagePart = { text: string; value?: boolean; missing?: boolean };

/** The message split into fixed text and filled-in values, so values can be highlighted. Null when no template exists for the language. */
export function renderCandidateMessage(item: CandidateMessageItem): MessagePart[] | null {
  const body = BODIES[item.language ?? ""];
  if (!body) return null;
  const values = [item.name, item.shift_date, item.pickup_time, item.pickup_location, item.destination, item.driver];
  return body.split(/(\{\{[1-6]\}\})/).filter(Boolean).map((piece) => {
    const slot = /^\{\{([1-6])\}\}$/.exec(piece);
    if (!slot) return { text: piece };
    const value = values[Number(slot[1]) - 1];
    return value ? { text: String(value), value: true } : { text: "missing", value: true, missing: true };
  });
}
