import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lead Enrichment",
  description:
    "Find company descriptions, products, leadership, and public contacts with links to their sources.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased selection:bg-blue-100 selection:text-blue-950">
        {children}
      </body>
    </html>
  );
}

