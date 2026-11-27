import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import "./workspace-theme.css";

export const metadata: Metadata = {
  title: {
    default: "ResQGrid | Public Emergency & Rescue Coordination Portal",
    template: "%s | ResQGrid",
  },
  description:
    "Public emergency rescue request portal, spatial demand clustering, and disaster resource deployment platform.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body>
        <Script id="workspace-theme" strategy="beforeInteractive">
          {`try { document.documentElement.classList.toggle("dark", localStorage.getItem("floodops-theme") === "dark"); } catch {}`}
        </Script>
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
