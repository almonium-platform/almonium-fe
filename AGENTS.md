# Repository agent guidance

## Answer first, then build

When the owner's message asks a question, answer it before doing anything
else. The answers come first in the reply, in plain words, one for each
question asked, and only then does the work start. A message that both asks
and tells ("why three? put it in one place") gets its answers first and the
change second. Do not answer by pointing at a change you are about to make,
and do not leave a question for the summary at the end of the work. (The
owner, 5 December 2026: five questions went unanswered while an
implementation ran.)

## Product stage: pre-launch

Almonium has no live users. The owner drops and reseeds state whenever it is
convenient - the backend database, the Stream application, Firebase, all of it -
so nothing already stored is worth preserving for its own sake.

- Do not write code whose only purpose is to carry existing state across a
  change: backfills, migrations of cached or persisted client state, branches
  that read an old shape. Change the shape and start clean.
- Prefer the simpler change even when it invalidates what is stored. Say plainly
  in the handoff that it does, and let the owner reseed.
- Revisit this section the moment the product has real users.

## Almonium ecosystem

This Angular client is part of a coordinated workspace with neighboring
repositories:

- `../almonium-be` owns the Spring Boot API, Firebase-session exchange,
  HttpOnly cookie security, Liquibase migrations, and backend CI/CD. For API
  DTO, route, error-contract, authentication, cookie/CSRF/CORS, or user-flow
  changes, inspect and update the backend as needed; commit each repository's
  changes separately. Read `../almonium-be/AGENTS.md` first, and consult its
  authentication and local-development documents before changing auth flows.
- `../almonium-infra` owns deployed topology, Ansible, Compose templates,
  Traefik, shared PostgreSQL/RabbitMQ, and encrypted runtime configuration.
  It is the source of truth for deployment configuration and secrets. Read its
  `AGENTS.md` before changing it; never copy vault material or production
  credentials into this repository.
- `../almonium-mobile` is the Expo SDK 54 React Native client for iOS and
  Android. It shares the backend API and product flows, but uses Firebase
  bearer tokens and native/Expo distribution rather than the browser's
  HttpOnly-cookie session or this repository's container deployment. Coordinate
  API DTO, authentication, and user-flow changes across both clients.

- Keep `src/environments/environment*.ts` aligned with the API environment
  being targeted. A frontend environment/configuration change may require the
  matching backend binding and infra deployment configuration.
- The frontend staging workflow builds an ARM64 image and invokes the infra
  repository's frontend Ansible playbook; production follows from the same
  commit unless the repository variable `PROD_FOLLOWS_STAGING` holds it back,
  and `deploy-prod.yaml` is the manual path for rollbacks and held releases.
  `main` is moved by the pipeline to the commit production runs; never merge
  into it.
  SSH access does not authorize bypassing this deployment path or making
  ad-hoc production changes.
- For an end-to-end feature, validate the browser behavior against the matching
  backend environment, including cookies and CSRF behavior where applicable.
- The owner checks every change immediately in the local app. When a task
  changes `../almonium-be/src/main`, rebuild and restart the local backend
  container before handing off (see the backend's `AGENTS.md` for the two
  commands), and confirm the endpoint answers with the new behaviour. Frontend
  changes reach the owner's `ng serve` (typically running in the local
  `almonium-fe` container from `docker-compose.local.yaml`) by live reload; if
  `package-lock.json` changes, restart `almonium-fe` so its startup check runs
  `npm ci`. Do not leave either side running stale code.

- Finish every implementation iteration with a Git commit after the requested work has been verified.
- Before committing, review the diff, preserve unrelated user changes, and run the checks appropriate to the change.
- For a control that greys out on a condition, say in one line under it what the reader still has to do, and
  check it with `npm run harness` (see the README) rather than leaving a greyed button that explains nothing.
- If a requested iteration cannot be completed or verified, explain the blocker instead of creating a misleading success commit.
- Push when done. After a verified commit, push it to `develop` without asking
  first: the owner wants finished work deployed, and a commit left local slows
  everyone down. A push also carries any other unpushed commits on `develop`;
  that is expected. If the remote moved, rebase onto it and push. Stop to ask
  only when you know the push would ship something broken or half-done. Never
  force-push a shared branch, and never merge into a `main` the pipeline owns.
- Keep dependency upgrades reproducible by committing both `package.json` and `package-lock.json`.
