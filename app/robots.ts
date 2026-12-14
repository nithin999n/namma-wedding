import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/account", "/admin", "/api/", "/verify-email", "/forgot-password", "/checkout", "/search", "/matches", "/profile/"] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
