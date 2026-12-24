import type { Metadata } from "next";
import Link from "next/link";
import { getSiteUrl } from "@/lib/seoConfig";

const APP_NAME = "ReelGenz";
const CONTACT_EMAIL = "reelgenz.app@gmail.com";
const desc =
  "Privacy Policy for ReelGenz (www.reelgenz.app), explaining how we collect, use, store, and protect your data.";

export const metadata: Metadata = {
  title: `Privacy Policy — ${APP_NAME}`,
  description: desc,
  keywords: ["ReelGenz privacy policy", "ReelGenz data protection", "AI reel generator privacy"],
  alternates: { canonical: "/privacy" },
  openGraph: {
    title: `Privacy Policy — ${APP_NAME}`,
    description: desc,
    url: `${getSiteUrl()}/privacy`,
    type: "website",
  },
  twitter: {
    card: "summary",
    title: `Privacy Policy — ${APP_NAME}`,
    description: desc,
  },
  robots: { index: true, follow: true },
};

export default function PrivacyPage() {
  return (
    <main
      style={{
        flex: 1,
        width: "100%",
        maxWidth: "42rem",
        margin: "0 auto",
        padding: "2rem 1.25rem 4rem",
        lineHeight: 1.6,
      }}
    >
      <p style={{ marginBottom: "1.5rem" }}>
        <Link href="/" style={{ color: "#00d4ff" }}>
          ← Back
        </Link>
      </p>
      <h1 style={{ fontSize: "1.75rem", marginBottom: "0.5rem" }}>
        Privacy Policy — {APP_NAME}
      </h1>
      <p style={{ color: "#9ca3af", fontSize: "0.875rem", marginBottom: "2rem" }}>
        Effective date: December 25, 2026
      </p>

      <section style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.5rem" }}>1. Overview</h2>
        <p style={{ color: "#d1d5db", fontSize: "0.95rem" }}>
          This Privacy Policy explains how {APP_NAME} (“we”, “us”, or “our”) collects, uses, stores,
          and protects information when you use our web application at{" "}
          <a href="https://www.reelgenz.app" style={{ color: "#00d4ff" }}>
            https://www.reelgenz.app
          </a>{" "}
          (the “Service”). By using {APP_NAME}, you agree to the practices described in this policy.
        </p>
      </section>

      <section style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.5rem" }}>2. Information We Collect</h2>
        <ul
          style={{
            color: "#d1d5db",
            fontSize: "0.95rem",
            paddingLeft: "1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.5rem",
          }}
        >
          <li>
            <strong style={{ color: "#e8e8e8" }}>Account information:</strong> If you sign up or log
            in, we store your email address and account identifier to manage your {APP_NAME} account
            and video generation credits.
          </li>
          <li>
            <strong style={{ color: "#e8e8e8" }}>Video generation inputs:</strong> Options you
            select (such as news niche, voice, and generation requests) and temporary job metadata
            needed to render your reel.
          </li>
          <li>
            <strong style={{ color: "#e8e8e8" }}>TikTok account data (optional):</strong> When you
            choose to connect your TikTok account via TikTok Login Kit, we request only the{" "}
            <code>user.info.basic</code> and <code>video.upload</code> scopes. We use your basic
            profile information (display name and open ID) to confirm your connected account in the
            UI, and your OAuth access token is stored solely in an encrypted, HTTP-only session
            cookie to upload generated videos to your TikTok inbox as drafts at your explicit
            request. We never post publicly without your action in TikTok and we never sell TikTok
            data.
          </li>
          <li>
            <strong style={{ color: "#e8e8e8" }}>Payment information:</strong> If you purchase
            credits, payments are processed by Stripe. {APP_NAME} does not store your full payment
            card details.
          </li>
          <li>
            <strong style={{ color: "#e8e8e8" }}>Technical and log data:</strong> Standard server
            logs (such as IP address, browser type, and timestamps) used for rate limiting, abuse
            prevention, and reliability.
          </li>
        </ul>
      </section>

      <section style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.5rem" }}>3. How We Use Information</h2>
        <p style={{ color: "#d1d5db", fontSize: "0.95rem" }}>
          We use collected information strictly to operate and improve {APP_NAME}: generating
          short-form videos, managing user credits, authenticating optional TikTok connections,
          uploading user-approved video drafts to TikTok, preventing abuse, and responding to
          support requests. We do not sell your personal information to third parties.
        </p>
      </section>

      <section style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.5rem" }}>
          4. Third-Party Service Providers
        </h2>
        <p style={{ color: "#d1d5db", fontSize: "0.95rem" }}>
          {APP_NAME} relies on trusted infrastructure and API providers to deliver the Service,
          including cloud hosting, database/authentication (Supabase), caching (Upstash), payment
          processing (Stripe), AI and media APIs (OpenAI, stock media providers), and TikTok APIs
          when you connect TikTok. Each provider processes data under its own privacy policy.
        </p>
      </section>

      <section style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.5rem" }}>
          5. Data Retention and Security
        </h2>
        <p style={{ color: "#d1d5db", fontSize: "0.95rem" }}>
          Temporary generated video files and job records are automatically purged after a short
          window needed for preview and download. TikTok OAuth tokens are encrypted inside your
          browser session cookie and expire automatically or immediately when you disconnect or
          clear cookies. Account and credit records are retained while your account remains active.
        </p>
      </section>

      <section style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.5rem" }}>
          6. Your Rights and Controls
        </h2>
        <p style={{ color: "#d1d5db", fontSize: "0.95rem" }}>
          You can disconnect TikTok from {APP_NAME} at any time by clearing site cookies or revoking{" "}
          {APP_NAME}’s access in your TikTok account settings. You may request access to, correction
          of, or deletion of your account data by emailing{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} style={{ color: "#00d4ff" }}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </section>

      <section style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.5rem" }}>7. Children’s Privacy</h2>
        <p style={{ color: "#d1d5db", fontSize: "0.95rem" }}>
          {APP_NAME} is not directed to children under 13 (or the minimum age required in your
          jurisdiction), and we do not knowingly collect personal information from children.
        </p>
      </section>

      <section style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.5rem" }}>8. Changes to This Policy</h2>
        <p style={{ color: "#d1d5db", fontSize: "0.95rem" }}>
          We may update this Privacy Policy from time to time. When we do, we will revise the
          effective date at the top of this page. Continued use of {APP_NAME} after changes take
          effect constitutes acceptance of the updated policy.
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.5rem" }}>9. Contact Us</h2>
        <p style={{ color: "#d1d5db", fontSize: "0.95rem" }}>
          If you have any questions or privacy requests regarding {APP_NAME}, please contact us at{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} style={{ color: "#00d4ff" }}>
            {CONTACT_EMAIL}
          </a>{" "}
          or via our{" "}
          <Link href="/contact" style={{ color: "#00d4ff" }}>
            Contact page
          </Link>
          .
        </p>
      </section>
    </main>
  );
}
