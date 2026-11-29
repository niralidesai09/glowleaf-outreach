import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "imapflow", "nodemailer", "mailparser", "postgres", "xlsx"],
};

export default nextConfig;
