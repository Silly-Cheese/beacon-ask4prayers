# Beacon Scholars — Implementation & operational readiness

Repository: \`Silly-Cheese/beacon-ask4prayers\` • GitHub Pages: \`beacon.ask4prayers.com\` • Firebase: \`beacon-ask4prayers\`.

## Current build
- Coordinated **black, ivory and warm-beige** visual system based on The Prayer Project's \`theme.css\`, \`home.css\`, and Beacon recognition pages.
- Student users **must create a Firebase email/password account**; email verification is required for final submission.
- Four application steps: student details, personal essay, references and guardian, then review and submission.
- Drafts autosave to Firestore through authenticated callable functions; protected from all direct client Firestore reads and writes. Resuming a draft requires account sign-in.
- Official nominations: named, confidential or fully anonymous. Nominees **do not** have to reapply. Fully anonymous nominators cannot serve as verified references.
- Private one-time invitations for one academic and one character reference and guardian consent; recipient responses are recorded and require administrative identity checks before being marked verified.
- Nominated students can claim their existing entry using an email-bound invite token and their own verified Firebase account.
- Review queue, 100-point rubric, conflict recusals, founder or committee review, administrator eligibility decisions, conditional final decisions and audit logs.
- Selection record, Scholar Passport, print-ready founder-signed-name letter and certificate, optional personalized note, digital/mail preference.
- Future opportunity categories and acknowledgment of **recognition-only** status. Bibles Within Reach precedes any separate Beacon fundraising; possible future awards of $500–$10,000 are purely speculative and must not be marketed as funded.
- Program decisions are independent of donors.

## Deployment, first steps

See [DEPLOYMENT.md](DEPLOYMENT.md) for the current launch and verification commands.
1. Verify GitHub Pages uses main/root and HTTPS for beacon.ask4prayers.com.
2. Configure Firebase Authentication: Email/Password and Anonymous providers; authorize beacon.ask4prayers.com.
3. Run \`npm install\` in \`functions\` and deploy using the Firebase CLI from repo root:
   \`firebase deploy --project beacon-ask4prayers --only firestore:rules,storage,functions\`.
   **Do not deploy Firebase Hosting.**
4. Open or close both entry forms from the Committee page as a Beacon administrator.
5. Optionally install Firebase **Trigger Email** extension configured to watch the private \`mail\` collection. Set up SMTP with verified FROM address in the extension. Then set \`BEACON_EMAIL_ENABLED=true\` in Functions environment before deployment to queue invitation and decision messages. Without it, authorized admins generate private URLs for secure manual delivery; do not imply an email was sent.
6. Use Google Cloud Application Default Credentials in a trusted environment and the server-only role script to designate a program administrator and add independent reviewers as they become available. Example in a terminal where ADC has been securely configured:
   \`node grant-role.cjs admin@example.org admin\`
   \`node grant-role.cjs reviewer@example.org reviewer\`
   Do not run the role script from a public website, do not commit credentials. Make sure \`firebase-admin\` is available from the current working directory (run \`npm install\` under the functions folder and run script from there with \`node ../scripts/grant-role.cjs\`).
7. Test with fictional data and Firebase Emulator Suite before processing student information. Sign out/in after custom claims change.

## Essential safeguards and limits
- A complete nomination is a valid *entry*, not a guaranteed final selection.
- Reference/contact data on a nomination may be missing; admin can correct it before issuing invitations.
- Fully anonymous nominators supply no identifying name/email; server-side abuse/security metadata may still exist.
- Verified nominator statements may count as one reference only after a deliberate independent identity check; the other reference must be separate.
- Parents/guardians of minors sign a private form; program administrators verify it. **Typed signatures plus emailed links alone are not universally sufficient for legally mandated verifiable parental consent.** Review the program's legal status and requirements with counsel before processing minors.
- Reviewers cannot access confidential nominators' identities; admins can. Guardian and reference statements never appear on a public site.
- Only an administrator may prepare the print-ready award letter/certificate for an active selected Scholar record. The student Passport retains delivery preferences; actual document delivery is handled by the administrator. Document preparation is audited; browser print completion is not assumed. Printed founder's name is not a cryptographic signature.
- Public recognition is optional; the platform does not publish home addresses or protected reference responses.
- Only authenticated server-side administrators can manage invitations and finalize selections.
- Domain verification, Firebase project configuration, SMTP extension, custom roles and public intake must be finished by the site operator. This repository cannot activate those console settings.
- Intake starts closed on a fresh deployment. An administrator opens or closes both entry forms from the Committee page.

## Remaining production acceptance work
- Publish approved privacy, eligibility, record-retention and child protection policies, including an appeals/corrections procedure.
- Operationally verify consent and reference sender identities, student age and GPA eligibility (2.5 or greater per founding program rules).
- Add hardened spam controls beyond per-account rate limits.
- Configure transactional email, delivery retry and bounced-email reconciliation.
- Conduct a supervised full test across student, anonymous nominator, guardian, references, committee and Scholar acceptance.
- Consider server-rendered PDF issuance with document signature metadata and official mail-fulfillment tracking when ready.

## Collections

- `programSettings/{cycle}`: public intake status managed through the admin-only callable function.
- \`drafts\`: private applicant drafts
- \`entries\`: official self/nomination submissions and Scholar records
- \`entries/{id}/references\`: private reference statements
- \`entries/{id}/reviews\`: committee scorecards
- \`entries/{id}/recusals\`: conflict records
- \`invitations\`: one-use hashed private invite tokens
- \`auditLogs\`: restricted action audit trail
- \`submissionQuotas\`, \`selfSubmissionKeys\`: anti-abuse and duplication controls
- \`mail\` (optional): Firebase Trigger Email extension queue, server-writable only

## Operations and fairness
- The program operates in annual cycles, initially 2027.
- Two verified references; guardian approval when under 18; no automatic public exposure.
- Committee decisions use 3–5 independent evaluations, including two recommendations for selection when selecting a Scholar. With fewer than three evaluations, a non-recused administrator can finalize using their own saved, matching recommendation. Beacon records this as a founder review.
- Future Bibles Within Reach completion and fundraising do not affect today's honorary-only selections.

## Class of 2027 existing-record advancement

Administrator-only `restoreMyRecusal`, `advanceExistingRecordToFinalist`, and `prepareRecognitionDocument` enforce per-entry authorization and transactional audit events. Finalist advancement uses documented existing materials; additional references and nomination follow-up are not selection gates for this cycle. Grade/GPA eligibility and guardian authorization remain mandatory. A test record may produce a marked test copy; a real record must have an active Scholar ID. Sole-founder final selection still uses the separate founder decision process.

## Confidential result release

`programSettings/{cycle}` stores the administrator-operated `resultsWithheld` setting and release epoch. The Class of 2027 defaults to withheld with no migration required. Individual exceptions only apply to the current epoch and status; a new decision clears the exception. Student APIs mask unreleased outcomes as `results_pending`, including Scholar identity and features. Public verification and Scholar claims require an actually released selected record. While held, final and eligibility-decline decisions do not queue new automatic decision mail. Release does not replay prior notifications. Admin-only previews remain available independently of release. The updated print templates set a per-job paper orientation and restore portrait afterward. The selection test suite checks these behaviors.
