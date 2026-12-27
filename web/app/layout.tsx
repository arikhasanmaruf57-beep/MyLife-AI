import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
export const metadata: Metadata = { title: "MyLife AI — Personal Life OS", description: "Satu ruang untuk mengatur keuangan, jadwal, tugas, dan kehidupanmu." };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="id"><body><AppShell>{children}</AppShell></body></html>; }
