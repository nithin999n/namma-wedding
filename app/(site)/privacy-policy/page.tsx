import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";
import { PhoneLink } from "@/components/site/contact-links";
import { business, proprietorLine, site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "How Nammawedding collects, uses, shares and protects your personal information on our matrimony platform.",
  alternates: { canonical: "/privacy-policy" },
};

// TODO(client): have this policy reviewed by a lawyer before launch.
export default function PrivacyPolicyPage() {
  return (
    <LegalPage title="Privacy policy" intro="Your trust matters to us. This policy explains what we collect and why.">
      <p>
        {site.name} (<strong>“we”</strong>, <strong>“us”</strong>) is a matrimony platform at {site.domain}, run by{" "}
        <strong>{business.registeredName}</strong>, a sole proprietorship owned and operated by{" "}
        <strong>{proprietorLine}</strong>. This policy explains how we handle the personal information of members and
        visitors, in line with the Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.
        By using {site.name}, you agree to this policy.
      </p>

      <h2>1. Information we collect</h2>
      <ul>
        <li><strong>Account details:</strong> name, email address, mobile number, password (stored only in encrypted, hashed form), gender, date of birth and who the profile is created for.</li>
        <li><strong>Profile details you choose to share:</strong> height, marital status, mother tongue, religion, caste or community, gothra, location, education, occupation, income range, family details, lifestyle, horoscope details, a description about yourself, partner preferences and photos.</li>
        <li><strong>Contact details:</strong> your email address and mobile number. One mobile number can be used for only one account. We may verify it with a one-time code sent by SMS.</li>
        <li><strong>Payment information:</strong> the plan purchased, amount, date and transaction reference. Card, UPI and bank details are collected directly by our payment gateway partner. We never see or store them.</li>
        <li><strong>Activity on the site:</strong> interests, messages you send and receive, members you block or report, and (unless your plan includes private browsing) the profiles you visit, which paid members can see in &ldquo;Who viewed my profile&rdquo;.</li>
        <li><strong>Technical information:</strong> IP address, device and browser type and login times, used for security and to prevent misuse.</li>
      </ul>

      <h2>2. How we use your information</h2>
      <ul>
        <li>To create and manage your account and verify your email address (and, once SMS verification is switched on, your mobile number).</li>
        <li>To show your profile to other members and recommend suitable matches for marriage.</li>
        <li>To monitor profiles and photos, act on reports from members, and detect fake profiles, fraud and abuse.</li>
        <li>To process membership payments and send receipts.</li>
        <li>To send you service messages such as one-time codes, interest and message notifications and membership reminders. You can turn off each kind of notification email in Account settings.</li>
        <li>To check reported messages. Our team reads a message only when a member reports it.</li>
        <li>To respond to your questions and complaints, and to meet our legal obligations.</li>
      </ul>
      <p>We do not sell your personal information, and we do not use it for unrelated advertising.</p>

      <h2>3. Who can see your profile</h2>
      <ul>
        <li>
          <strong>Visitors who are not logged in</strong> see nothing about you unless you choose to show a public
          preview. If you tick &ldquo;Show a preview of my profile to visitors&rdquo; (it is off unless you turn it on),
          your first name, age, city, religion, occupation and profile ID can appear on our home page and our Browse
          profiles page. Your photo appears there blurred, unless you also choose &ldquo;Show my photo clearly to
          visitors&rdquo;; if your photos are limited to paid members, visitors only ever see them blurred. Visitors never
          see your last name, birth date, family details, income or contact details. Individual preview pages ask search
          engines not to index them. You can turn the preview off at any time under My profile, and it disappears from
          our pages within minutes.
        </li>
        <li><strong>Logged-in free members</strong> can see your photos (unless you limit them to paid members), first name, age, city, mother tongue and profile ID.</li>
        <li><strong>Logged-in paid members</strong> can see your complete profile, and your phone number and email within the contact limit of their plan.</li>
        <li>
          <strong>Authorised staff of {site.name}</strong> can access member data for safety and support: your profile,
          all your photos (also private ones and ones we removed), contact details, membership and payments, reports,
          login history, and your matches (accepted interests, when they were sent and accepted, and whether a chat was started). Staff log in with a second security step, and each time they open a member&apos;s details
          or a match it is recorded. They never see your password or one-time codes, and they cannot read your private chats: only
          a message that a member reports to us.
        </li>
        <li>
          <strong>Success stories:</strong> if you and your match share your story, we publish the text, the photo, your
          first names and cities on our website only when you have both agreed to it and our team has approved it. Either
          of you can withdraw at any time, which removes the story from the website and deletes it.
        </li>
        <li>Only published profiles appear in search or in the public preview; profiles our team hides or blocks do not. Your email and phone number are never shown on public pages.</li>
      </ul>

      <h2>4. Sharing with others</h2>
      <p>We share information only with:</p>
      <ul>
        <li>service providers who help us run {site.name}: hosting, email and SMS delivery, and payment processing, under confidentiality obligations;</li>
        <li>government or law enforcement authorities, when required by law or to protect the safety of our members.</li>
      </ul>

      <h2>5. Cookies</h2>
      <p>
        We use one essential, secure cookie to keep you logged in. We do not use advertising or third-party tracking
        cookies. If you block cookies, you will not be able to log in.
      </p>

      <h2>6. Data security and retention</h2>
      <p>
        We use encrypted connections (HTTPS), hashed passwords, access controls, a second login step for our staff, a record of what staff open and change, and regular backups. We keep login history for up to 180 days. We keep your
        information while your account is active. You can delete your account yourself from Account settings. When
        you do, we remove your profile from search straight away and remove or anonymise your personal information
        (name, contact details, profile details, photos and the messages you sent) at once, and in any case within 90
        days, including backups. Payment records are kept for as long as tax and accounting laws require.
      </p>

      <h2>7. Your rights</h2>
      <p>You may at any time:</p>
      <ul>
        <li>view and correct your profile information from your account;</li>
        <li>change who can see your photos, and turn the public preview on or off;</li>
        <li>hide your profile for a while, choose which emails you receive, and block members (Account settings);</li>
        <li>withdraw consent and delete your account yourself from Account settings, or ask our support team to do it;</li>
        <li>download a copy of the personal information we hold about you (Account settings → Your data);</li>
        <li>raise a complaint with our Grievance Officer (see below).</li>
      </ul>

      <h2>8. Eligibility</h2>
      <p>
        {site.name} is only for people of legal marriageable age in India: women aged 18 or over and men aged 21 or
        over. We do not knowingly collect information about anyone younger.
      </p>

      <h2>9. Grievance Officer</h2>
      <p>
        <strong>{business.grievanceOfficerName}</strong>, Grievance Officer, {site.name}
        <br />
        <a href={business.mapsUrl} target="_blank" rel="noopener noreferrer">
          {business.addressLines.join(", ")}
        </a>
        <br />
        Email: <a href={`mailto:${business.grievanceEmail}`}>{business.grievanceEmail}</a>
        <br />
        Phone: <PhoneLink phone={business.grievancePhone} />
      </p>
      <p>We acknowledge complaints within 24 hours and aim to resolve them within 15 days.</p>

      <h2>10. Changes to this policy</h2>
      <p>
        We may update this policy from time to time. We will post the new version on this page with a new “last
        updated” date, and notify members by email of significant changes. Questions? <Link href="/contact">Contact us</Link>.
      </p>
    </LegalPage>
  );
}
