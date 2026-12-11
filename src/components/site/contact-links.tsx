import { business, telHref } from "@/lib/site";
import { cn } from "@/lib/utils";

/** Tap-to-call link; the visible text stays in the readable "+91 96202 33525" form. */
export function PhoneLink({ phone = business.phone, className }: { phone?: string; className?: string }) {
  return (
    <a href={telHref(phone)} className={cn("whitespace-nowrap", className)}>
      {phone}
    </a>
  );
}

/** The office address as a Google Maps link (opens in a new tab). */
export function AddressLink({
  className,
  inline = false,
}: {
  className?: string;
  /** One line separated by commas instead of one line per part. */
  inline?: boolean;
}) {
  return (
    <a
      href={business.mapsUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      aria-label={`${business.addressLines.join(", ")} (opens Google Maps in a new tab)`}
    >
      <address className="not-italic">
        {inline
          ? business.addressLines.join(", ")
          : business.addressLines.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
      </address>
    </a>
  );
}
