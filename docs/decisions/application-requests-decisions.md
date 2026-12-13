# Applications with a pitch, for jobs and client projects: decisions (Dec 2026)

**Status: agreed 11 Dec 2026, not built yet.** A stakeholder request after
Phase 3, recorded here so the scope change has a source.

## The request

Developers who want a job or want to lead a client project send a short
introduction with their application. The client reads the applications on
that job or project and replies to the ones they choose; the reply opens a
chat to see whether the developer fits. When the work is given to someone, the
other applications are kept as **previous requests**. Each developer can see
the jobs and projects they applied to and whether they are still open.

## Decisions

### One way to apply, for jobs and client projects

- **Jobs and client projects use the same application.** A developer learns
  one way to apply, and a client reviews applicants the same way in both
  places.
- **Jobs stop being first come, first served.** Today a developer *takes* an
  open job and it is theirs (NN-52). Instead, developers apply and the client
  picks one. Picking a developer moves the job to `Taken`, as taking does now;
  `Submitted → Approved` is unchanged. Anything that happens "when a developer
  takes a job" (such as repository access, #288) happens when they are picked.
- **Client projects keep Hire Lead.** The application is the existing
  application to lead (#4); the client's choice is the existing hire.
- **Not covered:** requests to join a team (Hire Devs, #5) and
  developer-created projects. They stay as they are; Hire Lead and Hire Devs
  stay distinct.
- **No cap on applications.** A job or project takes applications until
  someone is picked or the job expires. A cap may come later.

### The application is a pitch on top of the portfolio

- The developer writes a **short pitch**, why they fit this job or project:
  required, up to 1,000 characters (the current Hire Lead note limit).
- The client sees the pitch **beside a summary taken from the developer's
  portfolio** (headline, skills, rating, shipped NextNode projects, verified
  repositories) with a link to the full profile. The developer doesn't retype
  a résumé, so nothing goes out of date and nothing is claimed that the
  profile doesn't show.

### The chat opens when the client replies

- Applying **does not open a chat**. The application waits on the job or
  project for the client. (Today applying to lead opens a chat at once; this
  changes that.)
- **The pitch is the developer's only message until the client replies.**
  They can't write again before then.
- The client can **reply**, which opens a private chat with that developer
  tied to the job or project, or **leave it**. There is no "reject" step: an
  unanswered application simply stays an application.
- The developer can **withdraw** an application at any time before someone is
  picked.

### After someone is picked: previous requests

- When the client picks a developer (hires a Lead, or gives the job to
  someone), every other application on it becomes a **previous request**.
- **Previous requests lock, as closed applications do today.** They stay
  listed on the job or project in their own section, and the client can open
  and read them and their chats, but nobody can reply.
- **A locked chat says why.** It shows "This job/project was given to someone
  else" at the top, so the developer is never left wondering whether they are
  still in the running.

### What the developer sees

- An **Applied** list on the Teams page (client projects) and on Jobs, one
  row per application, with its state:
  - **Waiting**: applied, no reply yet.
  - **In conversation**: the client replied; opens the chat.
  - **Filled**: given to someone else.
  - **Picked**: given to them; links to the team or the job.
  - **Withdrawn**.
- The developer is told when a client replies and when the job or project is
  filled.

### Existing data

- Open lead applications that already have a chat keep it.
- Jobs already taken, submitted or approved are unchanged.
