import type { Metadata, Viewport } from "next";
import { DM_Sans, Sora } from "next/font/google";
import { connection } from "next/server";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import "./globals.css";

const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Nossa Sala", template: "%s · Nossa Sala" },
  description: "Cada um no seu ritmo. Sempre juntos.",
};

export const viewport: Viewport = {
  themeColor: "#0F1028",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  return (
    <html lang="pt-BR" className={`${sora.variable} ${dmSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
