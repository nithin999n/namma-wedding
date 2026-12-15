/** Unit tests: contact details hidden in profile text are caught, ordinary profile text is not. Run with `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { contactInfoMessage, findContactInfo } from "../src/lib/contact-filter";

const flagged = (text: string) => findContactInfo(text);

describe("contact filter: phone numbers", () => {
  for (const text of [
    "Call me on 9876543210",
    "Mobile: +91 98765 43210",
    "98765-43210 (father)",
    "Reach us at 0836 2345678",
    "(+91) 98-765-432-10",
    "My number is ೯೮೭೬೫೪೩೨೧೦",
    "nine eight seven six five four three two one zero",
    "Whatsapp: 9 8 7 6 5 4 3 2 1 0",
  ]) {
    it(`flags "${text}"`, () => assert.ok(flagged(text).includes("phone"), JSON.stringify(flagged(text))));
  }
});

describe("contact filter: email addresses", () => {
  for (const text of [
    "Write to ramesh.k@gmail.com",
    "ramesh @ yahoo.co.in",
    "ramesh at gmail dot com",
    "ramesh(at)outlook(dot)com",
    "ramesh [at] rediffmail.com",
    "id is ramesh99 on gmail.com",
  ]) {
    it(`flags "${text}"`, () => assert.ok(flagged(text).includes("email"), JSON.stringify(flagged(text))));
  }
});

describe("contact filter: links and social media", () => {
  for (const text of [
    "See https://example.org/me",
    "www.myfamily.in",
    "Visit ramyaphotos.com for more",
    "wa.me/919876543210",
    "insta @ramya_k",
    "Instagram id: ramya.k",
    "my fb handle is ramya123",
  ]) {
    it(`flags "${text}"`, () => assert.ok(flagged(text).includes("link"), JSON.stringify(flagged(text))));
  }
});

describe("contact filter: ordinary profile text passes", () => {
  for (const text of [
    "I completed my B.Com and M.Com from Karnataka University, Dharwad.",
    "B.E. / B.Tech in Computer Science (2015-2019), then M.Sc. in Physics.",
    "Studied M.Sc.in Chemistry at Mysuru.",
    "Working as an ASP.NET and VB.NET developer at Infosys, Bengaluru.",
    "I work at Infosys. Love music, cricket and travelling.",
    "Software engineer @Infosys, Hubballi.",
    "Height 5'8\", born in 1995. 2 brothers, 1 sister, both married.",
    "We are a family of five from Udupi. One brother is a doctor.",
    "Looking for someone kind, family oriented and well educated.In my free time I read.",
    "Annual income 10-15 lakh. Own house in Belagavi since 2010.",
    "ನಮಸ್ಕಾರ! ನಾನು ಧಾರವಾಡದವಳು. ೨ ಸಹೋದರರು.",
    "I am at home most weekends, and at temple on Mondays.",
  ]) {
    it(`passes "${text}"`, () => assert.deepEqual(flagged(text), []));
  }
  it("passes empty values", () => {
    assert.deepEqual(findContactInfo(null), []);
    assert.deepEqual(findContactInfo(""), []);
  });
});

describe("contact filter: message", () => {
  it("names what was found", () => {
    assert.match(contactInfoMessage(["phone"]), /^Please remove phone numbers\./);
    assert.match(contactInfoMessage(["phone", "email", "link"]), /phone numbers, email addresses and links or social media IDs/);
  });
});
