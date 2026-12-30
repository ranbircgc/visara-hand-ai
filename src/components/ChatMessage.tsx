import { Bot, User } from "lucide-react";
export type Role = "user" | "assistant";
export function ChatMessage({
  role,
  content,
  pending,
}: {
  role: Role;
  content: string;
  pending?: boolean;
}) {
  return (
    <article className={"message " + role}>
      <span className="message-icon" aria-hidden="true">
        {role === "user" ? <User size={17} /> : <Bot size={17} />}
      </span>
      <div className="message-body">
        <span className="message-name">{role === "user" ? "You" : "Visara"}</span>
        <p>{content || (pending ? "Thinking locally…" : "")}</p>
      </div>
    </article>
  );
}
