import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

function isLoopbackHost(host: string): boolean {
  const hostname = host.startsWith("[")
    ? host.slice(1, host.indexOf("]"))
    : host.split(":")[0];

  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const incoming = await headers();
  const host =
    incoming.get("x-forwarded-host") ??
    incoming.get("host") ??
    "localhost:3000";
  const protocol =
    incoming.get("x-forwarded-proto") ??
    (isLoopbackHost(host) ? "http" : "https");
  const origin = `${protocol}://${host}`;
  const socialImage = `${origin}/og.png`;

  return {
    metadataBase: new URL(origin),
    title: "The Gloam Coast",
    description:
      "Explore a connected dark-gothic medieval kingdom in a desktop-first WebGPU adventure.",
    icons: {
      icon: "/favicon.svg",
      shortcut: "/favicon.svg",
    },
    openGraph: {
      title: "The Gloam Coast",
      description:
        "Three cities, two ports and three dungeons in one streamed medieval kingdom.",
      type: "website",
      images: [
        {
          url: socialImage,
          width: 1440,
          height: 900,
          alt: "The Gloam Coast dark-gothic medieval adventure",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "The Gloam Coast",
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
