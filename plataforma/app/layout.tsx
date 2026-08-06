import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host") ??
    "localhost:3000";
  const protocol =
    requestHeaders.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");
  const baseUrl = `${protocol}://${host}`;
  const imageUrl = new URL("/og.png", baseUrl).toString();

  return {
    metadataBase: new URL(baseUrl),
    title: "TRAZA | Evidence you can follow",
    description:
      "A youth-led media and information literacy platform where evidence—not popularity—drives verification.",
    applicationName: "TRAZA",
    openGraph: {
      type: "website",
      title: "TRAZA | Evidence you can follow",
      description:
        "Follow the evidence, not the virality. A working civic-tech prototype for UNESCO Youth Hackathon 2026.",
      images: [{ url: imageUrl, width: 1731, height: 908, alt: "TRAZA evidence trail" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "TRAZA | Evidence you can follow",
      description:
        "A youth-led MIL platform where evidence—not popularity—drives verification.",
      images: [imageUrl],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
