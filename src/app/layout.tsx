import type { Metadata } from "next";
import { IBM_Plex_Sans_Thai, Sarabun, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plexThai = IBM_Plex_Sans_Thai({
  variable: "--font-plex-thai",
  subsets: ["thai", "latin"],
  weight: ["600", "700"],
});
const sarabun = Sarabun({
  variable: "--font-sarabun",
  subsets: ["thai", "latin"],
  weight: ["400", "500"],
});
const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "CraftNull — แพลตฟอร์มงานพิมพ์ 3 มิติ 0% GP",
    template: "%s · CraftNull",
  },
  description:
    "CraftNull (From Null to Craft) เครือข่ายร้านรับพิมพ์ 3 มิติทั่วไทย ไม่หักเปอร์เซ็นต์ยอดขาย 0% GP พร้อมระบบพักเงินคุ้มครอง 50/50 และคลังผลงานจริงสไตล์ Pinterest",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${plexThai.variable} ${sarabun.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
