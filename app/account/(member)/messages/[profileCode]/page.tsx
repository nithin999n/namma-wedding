import { Suspense } from "react";
import type { Metadata } from "next";
import { MessageCircleOffIcon } from "lucide-react";
import { EmptyState } from "@/components/account/bits";
import { ChatView } from "@/components/messages/chat-view";
import { requireMemberPage } from "@/server/auth/page-guard";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { getThread } from "@/server/services/message.service";

/** The profile ID only (never the name) in the tab title. */
export async function generateMetadata({ params }: PageProps<"/account/messages/[profileCode]">): Promise<Metadata> {
  const { profileCode } = await params;
  const code = /^NW\d{4,8}$/i.test(profileCode) ? profileCode.toUpperCase() : null;
  return { title: code ? `Messages · ${code}` : "Messages" };
}

async function Chat({ params }: { params: PageProps<"/account/messages/[profileCode]">["params"] }) {
  const auth = await requireMemberPage();
  const { profileCode } = await params;
  const thread = await getThread(auth.id, profileCode, { markRead: true }).catch((e: unknown) => {
    if (e instanceof AppError && e.code === ErrorCode.NOT_FOUND) return null;
    throw e;
  });
  if (!thread) {
    return (
      <EmptyState
        icon={MessageCircleOffIcon}
        title="This conversation is not available"
        text="The member may have hidden or deleted their profile, or one of you has blocked the other."
        action={{ href: "/account/messages", label: "Back to messages" }}
      />
    );
  }
  return <ChatView profileCode={thread.other.profileCode} initial={thread} />;
}

export default function ChatPage(props: PageProps<"/account/messages/[profileCode]">) {
  return (
    <Suspense fallback={<div className="h-[calc(100dvh-12.5rem)] animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
      <Chat params={props.params} />
    </Suspense>
  );
}
