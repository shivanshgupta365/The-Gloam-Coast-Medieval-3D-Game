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
      default: "Dreamer: The Gloam Coast",
      template: "%s · Dreamer",
    },
    description:
      "Explore a connected dark-gothic medieval kingdom in a desktop-first WebGPU adventure.",
    icons: {
      icon: "/favicon.png",
      shortcut: "/favicon.png",
    },
    openGraph: {
      title: "Dreamer: The Gloam Coast",
      description:
        "Three cities, two ports and three dungeons in one streamed medieval kingdom.",
      type: "website",
      images: [
        {
          url: socialImage,
          width: 1672,
          height: 941,
          alt: "Dreamer: The Gloam Coast dark-gothic medieval adventure",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "Dreamer: The Gloam Coast",
      description:
        "A playable WebGPU investigation across a haunted medieval coast.",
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
