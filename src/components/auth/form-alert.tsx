import { AlertCircleIcon, CheckCircle2Icon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function FormAlert({ message, tone = "error" }: { message?: string | null; tone?: "error" | "success" }) {
  if (!message) return null;
  return (
    <Alert variant={tone === "error" ? "destructive" : "default"} className="mb-5">
      {tone === "error" ? <AlertCircleIcon /> : <CheckCircle2Icon />}
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
