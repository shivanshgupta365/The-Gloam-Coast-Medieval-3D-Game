import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const incoming = await headers();
  const host =
    incoming.get("x-forwarded-host") ??
    incoming.get("host") ??
    "localhost:3000";
  const protocol =
    incoming.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");
  const origin = `${protocol}://${host}`;
  const socialImage = `${origin}/og.png`;

  return {
    metadataBase: new URL(origin),
    title: {
      default: "Dreamer: Fractured Realms",
      template: "%s · Dreamer",
    },
    description:
      "Restore three procedural worlds in a desktop-first WebGPU game and graphics showcase.",
    icons: {
      icon: "/favicon.png",
      shortcut: "/favicon.png",
    },
    openGraph: {
      title: "Dreamer: Fractured Realms",
      description:
        "Three worlds. One fracture. A playable browser graphics showcase.",
      type: "website",
      images: [
        {
          url: socialImage,
          width: 1672,
          height: 941,
          alt: "Dreamer: Fractured Realms key art spanning three portal-linked worlds",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "Dreamer: Fractured Realms",
      description:
        "A playable WebGPU journey through nature, dark fantasy and neon velocity.",
      images: [socialImage],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
