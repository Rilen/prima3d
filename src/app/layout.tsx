import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Prima3D · STL → BFB para Cubify CubeX | Faculdade CNEC",
  description:
    "Converta modelos STL em arquivos .bfb prontos para a impressora Cubify CubeX (firmware v1.07), direto no navegador e sem cartucho com chip.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
