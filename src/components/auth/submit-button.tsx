import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SubmitButton({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <Button type="submit" size="lg" className="h-11 w-full text-base" disabled={pending}>
      {pending ? <Loader2Icon className="size-4 animate-spin" aria-hidden="true" /> : null}
      {children}
    </Button>
  );
}
