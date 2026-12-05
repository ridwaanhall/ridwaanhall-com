import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildCv, has, summaryOf, type CvInput } from "./select";

const base: CvInput = {
  name: "Ridwan Halim",
  username: "ridwaanhall",
  email: "hi@ridwaanhall.com",
  location: "Boyolali, Indonesia",
  roles: ["AI Engineer", "ML Engineer", "Python Developer", "Data Analyst", "Fifth Role"],
  availability: "within 1 month",
  notes: "Passionate about building web apps. Seeking growth in machine learning.",
  longDescription: "I like quiet mornings. I mentored 50+ coders at a coding camp. I shipped 45+ projects with Python. My favourite colour is green.",
  experiences: [
    { title: "Founder", company: "RoneAI", start: "Jan 2023", end: "now", employmentType: "Full-time", workMode: "Remote", place: "Boyolali, Indonesia", responsibilities: ["a", "b", "c", "d"] },
    { title: "Chief Secretary", company: "IKA", start: "Sep 2021", end: "Jan 2022", employmentType: "", workMode: "", place: "", responsibilities: ["x"] },
  ],
  education: [{ degree: "S.Kom.", institution: "UTY", years: "2021 - 2025", achievements: [] }],
  skills: [["Languages", ["Python", "PHP"]]],
  projects: [{ title: "P", headline: "H", stack: ["FastAPI"] }],
  certifications: [
    { title: "Digital Marketing Basics", institution: "X", year: 2026, month: 5 },
    { title: "Applied Machine Learning", institution: "Dicoding", year: 2025, month: 2 },
    { title: "Learn Git and GitHub", institution: "LinkedIn", year: 2024, month: 1 },
  ],
};

describe("the CV's rules", () => {
  it("matches a word whole, so git is not found in Digital", () => {
    assert.ok(!has("Digital Marketing", ["git"]));
    assert.ok(has("Learn Git and GitHub", ["git"]));
    assert.ok(has("Full Stack Developer", ["full stack"]));
  });

  it("takes only sentences that count work, never a personal one", () => {
    const summary = summaryOf(base.notes, base.longDescription);
    assert.match(summary, /mentored 50\+ coders/);
    assert.match(summary, /shipped 45\+ projects/);
    assert.doesNotMatch(summary, /quiet mornings|green/);
  });

  it("leads with the roles looked for, four at most", () => {
    assert.equal(buildCv(base).headline, "AI Engineer | ML Engineer | Python Developer | Data Analyst");
  });

  it("leaves out a role with no technical title, and caps points at three", () => {
    const { experience } = buildCv(base);
    assert.deepEqual(experience.map((role) => role.company), ["RoneAI"]);
    assert.equal(experience[0].points.length, 3);
  });

  it("spans an organisation's roles by their dates, not by the order they are listed in", () => {
    // Listed editorially: the ongoing role is not first and the earliest is not last.
    const cv = buildCv({
      ...base,
      experiences: [
        { title: "Machine Learning Intern", company: "Camp", start: "Feb 2024", end: "Mar 2024", employmentType: "", workMode: "", place: "", responsibilities: [] },
        { title: "Machine Learning Mentor", company: "Camp", start: "Feb 2025", end: "Present", employmentType: "", workMode: "", place: "", responsibilities: [] },
        { title: "Web Developer Intern", company: "Camp", start: "Jan 2024", end: "Jan 2024", employmentType: "", workMode: "", place: "", responsibilities: [] },
      ],
    });
    assert.equal(cv.experience[0].period, "Jan 2024 - Present");
  });

  it("ends a span on the latest end when no role is ongoing", () => {
    const cv = buildCv({
      ...base,
      experiences: [
        { title: "Web Developer Intern", company: "Co", start: "Apr 2024", end: "May 2024", employmentType: "", workMode: "", place: "", responsibilities: [] },
        { title: "Software Intern", company: "Co", start: "Feb 2024", end: "Nov 2024", employmentType: "", workMode: "", place: "", responsibilities: [] },
      ],
    });
    assert.equal(cv.experience[0].period, "Feb 2024 - Nov 2024");
  });

  it("says how and where a role was held, beneath the organisation", () => {
    assert.equal(buildCv(base).experience[0].details, "Full-time | Remote | Boyolali, Indonesia");
  });

  it("keeps every distinct kind of role at one organisation, and drops empty parts", () => {
    const role = { start: "Jan 2024", end: "Present", workMode: "", responsibilities: [] };
    const cv = buildCv({
      ...base,
      experiences: [
        { ...role, title: "Freelance Developer", company: "Co", employmentType: "Freelance", place: "Bandung, West Java, Indonesia" },
        { ...role, title: "Software Engineer", company: "Co", employmentType: "Full-time", place: "Bandung, West Java, Indonesia" },
        { ...role, title: "Backend Developer", company: "Co", employmentType: "Full-time", place: "" },
      ],
    });
    assert.equal(cv.experience[0].details, "Freelance / Full-time | Bandung, West Java, Indonesia");
  });

  it("has no details line when nothing is known", () => {
    const cv = buildCv({
      ...base,
      experiences: [{ title: "Developer", company: "Co", start: "Jan 2024", end: "Present", employmentType: "", workMode: "", place: "", responsibilities: [] }],
    });
    assert.equal(cv.experience[0].details, "");
  });

  it("keeps only the latest education", () => {
    const cv = buildCv({
      ...base,
      education: [
        { degree: "SMA", institution: "Boarding School", years: "2015 - 2018", achievements: [] },
        { degree: "S.Kom.", institution: "UTY", years: "2021 - 2025", achievements: [] },
        { degree: "Bootcamp", institution: "X", years: "2019 - 2020", achievements: [] },
      ],
    });
    assert.deepEqual(cv.education.map((e) => e.institution), ["UTY"]);
  });

  it("lists the newest technical certificates only", () => {
    const { certifications } = buildCv(base);
    assert.equal(certifications.length, 2);
    assert.ok(!certifications.some((line) => /Digital Marketing/.test(line)));
    assert.match(certifications[0], /Applied Machine Learning/);
  });

  it("writes addresses in full and folds skills into eight lines", () => {
    const cv = buildCv({ ...base, skills: Array.from({ length: 12 }, (_, i) => [`G${i}`, [`s${i}`]] as [string, string[]]) });
    assert.ok(cv.contact.some((c) => c.text === "github.com/ridwaanhall" && c.href === "https://github.com/ridwaanhall"));
    assert.ok(cv.contact.some((c) => c.text === "linkedin.com/in/ridwaanhall"));
    assert.equal(cv.skills.length, 8);
    assert.match(cv.skills[7], /^Also: s7, s8/);
  });

  it("with no open-to-work profile, headlines the one role and leaves availability out", () => {
    // The gate itself lives in `lib/cv/load.ts` behind a cached DB read and is proved against
    // `/cv.md`; this pins only what `buildCv` prints for the no-work input.
    const cv = buildCv({ ...base, roles: ["AI Engineer"], availability: "", notes: "Builds web apps." });
    assert.equal(cv.headline, "AI Engineer");
    assert.ok(!cv.contact.some((c) => /^Available/.test(c.text)));
  });
});
