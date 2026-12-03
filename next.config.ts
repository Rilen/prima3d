import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Tudo roda no navegador: nenhuma rota de API, nenhum filesystem.
  // Pronto para deploy estático/funções na Vercel.
};

export default nextConfig;
