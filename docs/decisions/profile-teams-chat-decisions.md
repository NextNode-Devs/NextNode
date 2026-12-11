# Portfolio profile, Teams and chat: decisions (Dec 2026)

Stakeholder requests after Phase 3, recorded here so the scope change has a
source. Branch `feature/developer-portfolio-profile`.

## Developer portfolio profile

- One standard layout for every developer: a profile card on the left (photo,
  name, location, links, skills by group) and the work on the right (headline,
  rating and references, featured projects, about, experience, contact).
- **Real data only.** A section with nothing in it says so; nothing is
  invented. Projects shipped on NextNode are listed first, with the
  developer's role.
- New optional fields: location, LinkedIn, website, a role and description per
  project, and experience entries (work, education, certification,
  achievement; at most 12).
- **Profile pictures go through Clerk.** The browser uploads to Clerk; the
  backend reads the picture's URL back from Clerk's API, so it never accepts a
  picture URL from the browser. Set and removed in Settings.
- **The share link stays a strict allow-list.** It shows the new profile
  fields but not the résumé, shipped projects or references; those remain for
  signed-in people only.

## Navigation

- **Teams replaces My projects, Applications and Invitations** in the sidebar.
  The sidebar names each team the person is on, under Teams (at most six).
- **A team has no name of its own; it is named by its project's title.**
  There is one team per project.
- The Teams page has three tabs for developers: **Client projects** (teams they
  lead or joined, invitations and applications to lead, and to join),
  **Developer projects** (other developers' ideas they lead or joined, and
  requests to join), and **My projects** (ideas they proposed). A client sees
  their projects beside their Team Lead applicants, without tabs.
- The old `/dashboard/my-projects`, `/applications` and `/invitations` pages
  still work and count as Teams in the sidebar.

## Chat

- **Conversations moves from the sidebar to a chat bubble**, bottom right on
  every signed-in page except Conversations itself: open chats in two tabs
  (**Direct**: one-to-one; **Groups**: team chats), a red count of unread
  messages, a chat opened in place, and a full-width mode.
- **The Conversations page is the full-screen chat**: a wide bar of everyone
  the person is talking with, and beside the open chat its project's files,
  its people and its project. Files show only to those already allowed to read
  them (the client, the Team Lead and the team); applicants are told why not.
- **Typing and online are live hints, not records.** "Typing" is passed on to
  the conversation's other participants and never stored. "Online" means the
  account has a signed-in live connection, held in Redis for 90 seconds and
  renewed with each token refresh. Only a conversation's participants can see
  either, for that conversation.
