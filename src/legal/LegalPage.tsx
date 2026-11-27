import { useEffect, type ReactNode } from "react";
import { FileText, ShieldCheck } from "lucide-react";
import { setPageMetadata } from "../seo.js";
import { contactEmail as email } from "../contact.js";
import LegalFooter from "../ui/LegalFooter.js";
import "./legal.css";

type LegalDocument = "privacy" | "terms";

const updated = "26 November 2026";

const privacySections: { id: string; title: string; body: ReactNode }[] = [
  {
    id: "information",
    title: "Information Foleoo uses",
    body: (
      <>
        <p>We use information needed to run the menu service:</p>
        <ul>
          <li>
            <strong>Google account details:</strong> your Google account
            identifier, name, and email address when you sign in. Foleoo asks
            Google only for the OpenID, email, and basic profile scopes. It does
            not request access to Gmail or Google Drive.
          </li>
          <li>
            <strong>Venue content:</strong> venue name, description, address,
            contact number, website, opening hours, currency, menu categories,
            dishes, prices, offers, availability, social links, and photos you
            add. If you enter Wi-Fi details, the network name and password are
            stored with the venue.
          </li>
          <li>
            <strong>Account and security records:</strong> session and sign-in
            state, menu change records, and security counters used to protect
            the service from abuse.
          </li>
          <li>
            <strong>Menu activity totals:</strong> a daily count of published
            menu openings for each venue. These aggregate records do not contain
            a guest account, cookie, IP address, or visitor ID. Foleoo may
            combine the totals to understand overall service usage.
          </li>
          <li>
            <strong>Guest orders:</strong> when you place an order, we store the
            location you enter, items, quantities, prices, order time and status
            so the venue can fulfil it. Your browser tab stores your cart and a
            private receipt reference.
          </li>
          <li>
            <strong>Customer feedback:</strong> when a guest sends feedback to a
            venue, we store the message, venue, submission time, read status,
            and any full name the guest chooses to provide. The name is
            optional. The form does not ask for contact details; a guest may
            choose to include them in the message.
          </li>
          <li>
            <strong>Messages you send:</strong> if you email Foleoo, we receive
            your email address and the information in your message, including
            any venue or display details you choose to share.
          </li>
          <li>
            <strong>Technical information:</strong> requests to Foleoo may be
            logged with their method, page or endpoint, response status, and a
            request identifier. Rate limiting uses a one-way hashed key derived
            from an account or network address; Foleoo’s application log does
            not record request bodies.
          </li>
        </ul>
        <p>
          A guest can open a published menu without signing in. Foleoo does not
          build guest profiles or use advertising pixels or advertising cookies.
          Daily menu activity totals count menu openings, including QR scans,
          shared links, reloads, and repeat visits; they do not identify
          individual guests. The hosting provider may still process connection
          and platform information to deliver and secure the site.
        </p>
      </>
    ),
  },
  {
    id: "use",
    title: "How we use information",
    body: (
      <>
        <p>We use information to:</p>
        <ul>
          <li>create and secure owner accounts using Google sign-in;</li>
          <li>save, preview, publish, and serve venue menus and photos;</li>
          <li>deliver customer feedback to the venue that received it;</li>
          <li>keep menu edits restricted to the venue’s signed-in owner;</li>
          <li>prevent abuse, troubleshoot errors, and maintain the service;</li>
          <li>
            respond to support, display-pricing, privacy, or legal requests.
          </li>
        </ul>
        <p>
          We do not sell personal information or use it for targeted
          advertising. Google Fonts are loaded from Google’s servers for the
          site’s typography; when a browser needs those fonts, Google may
          receive connection information such as an IP address and browser
          details.
        </p>
        <p>
          Venues can attach YouTube videos to menu items. Opening a video player
          connects your browser to YouTube. YouTube receives your IP address and
          the Foleoo site origin.
        </p>
      </>
    ),
  },
  {
    id: "public-menus",
    title: "What becomes public",
    body: (
      <>
        <p>
          A saved draft is available only in the owner workspace. When you
          publish, the menu and venue details you entered become available to
          anyone with the public menu link or QR code. This can include the
          venue’s address, hours, social links, photos, and Wi-Fi network name
          and password. Public pages may be copied, shared, or indexed by search
          engines.
        </p>
        <p>
          You can change or unpublish content in the workspace. Unpublishing
          stops Foleoo from serving the menu as a published page, but cannot
          remove copies that other people or search services already made.
          Publish only information you intend guests to see.
        </p>
      </>
    ),
  },
  {
    id: "providers",
    title: "Service providers and transfers",
    body: (
      <>
        <p>
          Foleoo relies on service providers to operate the product. The
          application is hosted on Vercel and its PostgreSQL database is hosted
          by Neon in Singapore. Google provides owner sign-in and the web fonts
          used by the site. These providers process information under their own
          terms and privacy notices. Their systems may process information
          outside Nepal.
        </p>
        <p>
          We may disclose information if required by law or needed to protect
          users, the service, or another person. We do not share venue or
          account information with advertisers.
        </p>
        <ul className="legal-provider-links">
          <li>
            <a href="https://policies.google.com/privacy" rel="noreferrer">
              Google Privacy Policy
            </a>
          </li>
          <li>
            <a href="https://vercel.com/legal/privacy-notice" rel="noreferrer">
              Vercel Privacy Notice
            </a>
          </li>
          <li>
            <a
              href="https://www.databricks.com/legal/privacynotice"
              rel="noreferrer"
            >
              Neon / Databricks Privacy Notice
            </a>
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies and security",
    body: (
      <>
        <p>
          Foleoo uses essential first-party cookies for owner sessions and to
          protect Google sign-in. They are not used for advertising. Session
          cookies are marked HttpOnly and Secure in production. Sessions expire
          after seven days and require a new sign-in after 24 hours without
          activity; sign out ends the current session. Temporary sign-in state
          expires after ten minutes.
        </p>
        <p>
          We use access controls, encrypted HTTPS connections, and venue-scoped
          permissions. No internet service can promise absolute security, so
          please use a secure Google account and avoid putting private or
          sensitive information in a public menu.
        </p>
      </>
    ),
  },
  {
    id: "retention",
    title: "Retention and your choices",
    body: (
      <>
        <p>
          Account and venue content is kept while needed to provide the service
          and maintain your account. Sign-in sessions and temporary OAuth state
          expire as described above. Security audit records are scheduled for
          deletion after 180 days.
        </p>
        <p>
          You can correct venue content in your workspace and unpublish a menu.
          To ask for a copy of your account information, correct account data,
          or request account and content deletion, email{" "}
          <a href={`mailto:${email}`}>{email}</a> from the Google account
          associated with your Foleoo account. We may ask for information to
          verify the request. We will handle requests under applicable Nepalese
          privacy law and retain information only where there is a lawful need
          to do so.
        </p>
      </>
    ),
  },
  {
    id: "contact",
    title: "Contact and changes",
    body: (
      <>
        <p>
          Foleoo is the service operator. For privacy questions or requests,
          contact <a href={`mailto:${email}`}>{email}</a>.
        </p>
        <p>
          We may update this policy when the service or its data practices
          change. The date at the top shows the latest revision. If a change
          materially affects how information is used, we will provide notice
          through the service where practical.
        </p>
      </>
    ),
  },
];

const termsSections: { id: string; title: string; body: ReactNode }[] = [
  {
    id: "service",
    title: "Using Foleoo",
    body: (
      <>
        <p>
          These terms apply when you use Foleoo, a service for creating and
          publishing digital menus and their QR codes. The service is operated
          as Foleoo. Questions about these terms can be sent to{" "}
          <a href={`mailto:${email}`}>{email}</a>.
        </p>
        <p>
          By creating an account or using the owner workspace, you agree to
          these terms. If you manage a venue for someone else, you confirm that
          you are authorized to act for that venue.
        </p>
      </>
    ),
  },
  {
    id: "account",
    title: "Your account and venue",
    body: (
      <ul>
        <li>Sign in with a Google account and keep access to it secure.</li>
        <li>
          Give accurate information and update menu details when they change.
        </li>
        <li>
          You are responsible for activity in your account and for keeping your
          venue content backed up if you need a separate copy.
        </li>
        <li>
          Tell us promptly if you believe someone has accessed your account
          without permission.
        </li>
      </ul>
    ),
  },
  {
    id: "free-service",
    title: "Account plans and display enquiries",
    body: (
      <>
        <p>
          Foleoo offers Free and Pro account plans. You can request a Pro quote
          by email or WhatsApp. Foleoo confirms pricing and terms with you
          before manually activating Pro. Sending an enquiry does not place an
          order or collect payment.
        </p>
        <p>
          The <strong>Buy Displays</strong> area lets you select a display and
          email a pricing enquiry. It does not collect payment or confirm an
          order. Foleoo will confirm price, availability, print specifications,
          delivery, and purchase terms before accepting an order.
        </p>
      </>
    ),
  },
  {
    id: "content",
    title: "Your content and publishing",
    body: (
      <>
        <p>
          You keep the rights to content you provide. You give Foleoo permission
          to store, format, and display that content as needed to operate the
          service and to show a menu when you publish it.
        </p>
        <p>You are responsible for:</p>
        <ul>
          <li>
            having the rights and permissions needed for text, logos, links, and
            photos you upload;
          </li>
          <li>
            keeping prices, currency, offers, hours, availability, and venue
            information accurate;
          </li>
          <li>
            providing any legally required food, allergen, tax, or customer
            information for your venue;
          </li>
          <li>
            publishing only details you want the public to see, including any
            Wi-Fi name and password shown on the menu.
          </li>
        </ul>
        <p>
          Diners should confirm ingredients or allergen questions directly with
          venue staff. Foleoo does not verify venue information or prepare,
          sell, or deliver food or drinks.
        </p>
      </>
    ),
  },
  {
    id: "qr-links",
    title: "Menus, links, and QR codes",
    body: (
      <p>
        A published menu is visible to anyone with its link, including people
        who scan a printed QR code. You may edit or unpublish it in your
        workspace. We aim to keep published links stable, but cannot promise
        uninterrupted access or permanent availability. Check a QR code after
        printing and before distributing it. Links you add to social platforms
        and other websites are governed by those services’ own terms.
      </p>
    ),
  },
  {
    id: "acceptable-use",
    title: "Acceptable use",
    body: (
      <p>
        Do not use Foleoo to break the law, infringe another person’s rights,
        publish deceptive or harmful material, upload malicious files, probe or
        disrupt the service, bypass access controls, or access another venue’s
        account or content without permission.
      </p>
    ),
  },
  {
    id: "availability",
    title: "Changes and suspension",
    body: (
      <p>
        We may maintain, update, or temporarily suspend parts of Foleoo for
        security, legal, or operational reasons. Where practical, we will give
        notice before a material change. We may suspend access to address abuse,
        a security risk, or a legal requirement. We will consider the applicable
        laws of Nepal and any rights that cannot lawfully be restricted.
      </p>
    ),
  },
  {
    id: "responsibility",
    title: "Responsibility and legal rights",
    body: (
      <>
        <p>
          Foleoo is a menu publishing tool; venue owners control the information
          shown to diners. To the extent permitted by Nepalese law, Foleoo is
          not responsible for inaccurate venue content, venue operations, or
          third-party websites linked from a menu.
        </p>
        <p>
          These terms are governed by the laws of Nepal. Nothing in them removes
          a consumer protection right or other legal protection that cannot be
          excluded under the law that applies to you. Any remedy or limit of
          liability applies only to the extent permitted by that law.
        </p>
      </>
    ),
  },
  {
    id: "changes-contact",
    title: "Updates and contact",
    body: (
      <>
        <p>
          We may revise these terms as Foleoo changes. Continued use after an
          updated version takes effect means you accept the revised terms where
          the law permits. The current version is dated {updated}.
        </p>
        <p>
          For questions about these terms, email{" "}
          <a href={`mailto:${email}`}>{email}</a>.
        </p>
      </>
    ),
  },
];

export default function LegalPage({ document }: { document: LegalDocument }) {
  const isPrivacy = document === "privacy";
  const title = isPrivacy ? "Privacy Policy" : "Terms and Conditions";
  const sections = isPrivacy ? privacySections : termsSections;

  useEffect(() => {
    setPageMetadata({
      title: `${title} | Foleoo`,
      description: isPrivacy
        ? "How Foleoo uses account information, venue content, photos, and essential cookies."
        : "The terms for creating, publishing, and sharing a digital menu with Foleoo.",
      path: `/${document}`,
    });
  }, [title]);

  return (
    <main className="legal-page">
      <header className="legal-header">
        <a className="legal-brand" href="/login" aria-label="Foleoo sign in">
          Foleoo<span>.</span>
        </a>
        <nav className="legal-nav" aria-label="Legal pages">
          <a
            href="/privacy"
            aria-current={isPrivacy ? "page" : undefined}
            className={isPrivacy ? "is-current" : undefined}
          >
            Privacy
          </a>
          <a
            href="/terms"
            aria-current={!isPrivacy ? "page" : undefined}
            className={!isPrivacy ? "is-current" : undefined}
          >
            Terms
          </a>
          <a className="legal-sign-in" href="/login">
            Sign In
          </a>
        </nav>
      </header>

      <section className="legal-hero" aria-labelledby="legal-title">
        <div className="legal-hero-inner">
          <span className="legal-eyebrow">
            {isPrivacy ? (
              <ShieldCheck size={16} aria-hidden="true" />
            ) : (
              <FileText size={16} aria-hidden="true" />
            )}
            FOLEOO · {isPrivacy ? "YOUR PRIVACY" : "SERVICE TERMS"}
          </span>
          <h1 id="legal-title">{title}</h1>
          <p>
            {isPrivacy
              ? "A clear account of the information Foleoo uses, why it is needed, and what happens when a menu is published."
              : "The practical terms for creating, publishing, and sharing a Foleoo menu."}
          </p>
          <span className="legal-updated">
            {isPrivacy
              ? "Last updated 27 November 2026"
              : `Effective ${updated}`}
          </span>
        </div>
      </section>

      <div className="legal-layout">
        <nav className="legal-contents" aria-label="On this page">
          <span>On This Page</span>
          {sections.map((section) => (
            <a key={section.id} href={`#${section.id}`}>
              {section.title}
            </a>
          ))}
        </nav>

        <article className="legal-article">
          {sections.map((section) => (
            <section className="legal-section" id={section.id} key={section.id}>
              <h2>{section.title}</h2>
              {section.body}
            </section>
          ))}
          <div className="legal-contact-card">
            <span>
              {isPrivacy ? "Privacy request or question?" : "Need help?"}
            </span>
            <a href={`mailto:${email}`}>{email}</a>
          </div>
        </article>
      </div>

      <LegalFooter />
    </main>
  );
}
