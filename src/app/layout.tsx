import type { Metadata, Viewport } from "next";
import { Newsreader } from "next/font/google";
import "./globals.css";

const serif = Newsreader({
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  variable: "--font-serif",
  display: "swap",
});

const description =
  "Free citation generator. Cite websites, articles, books and videos in APA, MLA, Chicago and 10,000+ other styles. No ads, no account, no paywall.";

export const metadata: Metadata = {
  metadataBase: new URL("https://bib.garhyan.com"),
  title: "Bib",
  description,
  alternates: { canonical: "/" },
  openGraph: { title: "Bib", description, url: "/", type: "website" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e9e3da" },
    { media: "(prefers-color-scheme: dark)", color: "#0f0c0a" },
  ],
};

const themeScript = `try{var t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={serif.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
