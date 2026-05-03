import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OA MVP 权限工作台",
  description: "面向通用公文闭环、认证入口与角色导航的企业 OA MVP 原型",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
