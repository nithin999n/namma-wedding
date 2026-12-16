import { Suspense } from "react";
import type { Metadata } from "next";
import { MessageCircleIcon } from "lucide-react";
import { AccountPageHeading } from "@/components/account/section-page";
import { EmptyState } from "@/components/account/bits";
import { NoProfile } from "@/components/members/browse-bits";
import { ConversationList } from "@/components/messages/conversation-list";
import { requireMemberPage } from "@/server/auth/page-guard";
import { AppError } from "@/server/http";
import { getActiveSubscription } from "@/server/services/membership.service";
import { listConversations } from "@/server/services/message.service";

export const metadata: Metadata = { title: "Messages" };

async function Messages() {
  const auth = await requireMemberPage();
  const list = await listConversations(auth.id).catch((e: unknown) => {
    if (e instanceof AppError) return null;
    throw e;
  });
  if (!list) return <NoProfile />;
  if (!list.length) {
    const paid = (await getActiveSubscription(auth.id)) !== null;
    return (
      <EmptyState
        icon={MessageCircleIcon}
        title="No conversations yet"
        text={
          paid
            ? "Once a member accepts your interest (or you accept theirs), open their profile and tap “Start a conversation”."
            : "Conversations open once an interest is accepted. A paid member writes first, then you can reply for free."
        }
        action={paid ? { href: "/account/interests", label: "See my interests" } : { href: "/plans", label: "See membership plans" }}
      />
    );
  }
  return <ConversationList initial={list} />;
}

export default function MessagesPage() {
  return (
    <>
      <AccountPageHeading
        eyebrow="Messages"
        title="Messages"
        intro="Chat with members you are connected to. For your safety, never send money or bank details to anyone you meet online."
      />
      <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Messages />
      </Suspense>
    </>
  );
}
