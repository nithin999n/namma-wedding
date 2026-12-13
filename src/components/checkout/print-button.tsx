"use client";

import { PrinterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton() {
  return (
    <Button type="button" variant="outline" onClick={() => window.print()} className="h-11 rounded-full px-5 print:hidden">
      <PrinterIcon className="size-4" aria-hidden="true" /> Print or save as PDF
    </Button>
  );
}
