import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { DotMatrixBackground } from "@/components/DotMatrixBackground";

export const metadata: Metadata = {
  title: "Kalio — Predict Crypto Prices & Build Your .ai Track Record",
  description:
    "Pick a live crypto price target, slide your confidence from 1% to 99%, risk zero BNB, and build a permanent .ai accuracy score on BNB Smart Chain.",
  icons: {
    icon: [{ url: "/logo.svg", type: "image/svg+xml" }],
    shortcut: "/logo.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen w-full flex flex-col bg-[#090B0C] text-[#F2F5F3] overflow-x-clip relative">
        <DotMatrixBackground />
        <div className="relative z-10 min-h-screen w-full flex flex-col">
          <Providers>
            <Header />
            <main className="flex-1 w-full min-w-0 max-w-6xl mx-auto px-3.5 sm:px-6 py-5 sm:py-8">
              {children}
            </main>
            <Footer />
          </Providers>
        </div>
      </body>
    </html>
  );
}
