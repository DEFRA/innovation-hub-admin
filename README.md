# innovation-hub-admin

[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_innovation-hub-admin&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=DEFRA_innovation-hub-admin)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_innovation-hub-admin&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=DEFRA_innovation-hub-admin)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_innovation-hub-admin&metric=coverage)](https://sonarcloud.io/summary/new_code?id=DEFRA_innovation-hub-admin)

Core delivery platform Node.js Frontend Template.

- [Requirements](#requirements)
  - [Node.js](#nodejs)
- [Local stack](#local-stack)
  - [Start order](#start-order)
  - [Ports](#ports)
  - [Sign-in stub users](#sign-in-stub-users)
  - [Settings](#settings)
- [Pages and roles](#pages-and-roles)
- [Writing and reviewing playcards](#writing-and-reviewing-playcards)
  - [Switching card writing on](#switching-card-writing-on)
  - [Writing a card](#writing-a-card)
  - [Reviewing a card](#reviewing-a-card)
  - [Changing, hiding and undoing](#changing-hiding-and-undoing)
- [Server-side Caching](#server-side-caching)
- [Redis](#redis)
- [Local Development](#local-development)
  - [Setup](#setup)
  - [Development](#development)
  - [Production](#production)
  - [Npm scripts](#npm-scripts)
  - [Update dependencies](#update-dependencies)
  - [Formatting](#formatting)
    - [Windows prettier issue](#windows-prettier-issue)
- [Docker](#docker)
  - [Development image](#development-image)
  - [Production image](#production-image)
  - [Docker Compose](#docker-compose)
  - [Dependabot](#dependabot)
  - [SonarCloud](#sonarcloud)
- [Licence](#licence)
  - [About the licence](#about-the-licence)

## Requirements

### Node.js

Please install Node Version Manager [nvm](https://github.com/creationix/nvm)

To use the correct version of Node.js for this application, via nvm:

```bash
cd innovation-hub-admin
nvm use
```

## Local stack

The whole platform runs on your machine. The backend
([innovation-hub-backend](https://github.com/DEFRA/innovation-hub-backend)) runs in Docker with
the stores, the made-up content and media, and a sign-in stub standing in for Defra's Entra ID.
The frontend ([innovation-hub-frontend](https://github.com/DEFRA/innovation-hub-frontend)) and
this service run with `npm run dev`.

Every page except the open ones needs sign-in with one of this service's roles, and each page
says which of them it allows (as a hapi route scope):

- `Innovation.Admin`: importing content and ending people's sessions;
- `Innovation.Editor`: reviewing, placing and publishing playcards;
- `Innovation.Author`: writing playcards, and changing their own.

Anyone else is sent to the access-refused page.

### Start order

1. The backend's stack, from the backend repo: `docker compose up --build -d`. Its README's
   "Local stack" section has the details.
2. The frontend, from its repo: `npm run dev`. It takes port 3000.
3. This service, on port 3002, so it does not clash with the frontend. Put the backend's shared
   development token in `.env`, which is never committed: the backend records each sign-in, and
   sign-in fails without it:

   ```bash
   echo 'BACKEND_DEVELOPMENT_TOKEN=local-development-token' > .env
   PORT=3002 npm run dev
   ```

Then open <http://localhost:3002/>: you are sent to the sign-in stub. Sign in as `admin`.

To import a content package locally, open **Content**, then **Import a content package**. The form
posts the file to the CDP uploader in the backend's stack, on port 7337. Once it has the file, the
uploader sends you back here, using the address your browser gave it as the referrer.

`npm run dev` reloads the server when `src/server` or `src/config` change, and Vite serves the
stylesheets and scripts as you edit them.

This repo's own [compose.yml](./compose.yml) starts the same stores and sign-in stub, but not the
backend. It uses the same ports as the backend's stack: run one or the other, not both.

### Ports

| Port  | What                                 |
| :---- | :----------------------------------- |
| 3000  | Frontend                             |
| 3001  | Backend                              |
| 3002  | This service (`PORT=3002`)           |
| 4566  | Floci, standing in for AWS           |
| 6379  | Redis, for sessions with `npm start` |
| 8180  | Sign-in stub                         |
| 27017 | MongoDB, used by the backend         |

This service's default port is 3000, as in CDP, so set `PORT=3002` locally whenever the frontend
is running. Sign-in returns to port 3002 by default; on another port, set `EXTERNAL_BASE_URL` to
match.

### Sign-in stub users

Locally, sign-in goes to the stub at `http://localhost:8180/entra`, which the default settings
already point at. Its sign-in page asks for a user name, with no password:

| User name      | Roles                                    | What happens here             |
| :------------- | :--------------------------------------- | :---------------------------- |
| `admin`        | `Innovation.Reader`, `Innovation.Admin`  | Signed in                     |
| `author`       | `Innovation.Reader`, `Innovation.Author` | Signed in, as an author       |
| `author2`      | `Innovation.Reader`, `Innovation.Author` | Signed in, as a second author |
| `editor`       | `Innovation.Reader`, `Innovation.Editor` | Signed in, as an editor       |
| `reader`       | `Innovation.Reader`                      | The access-refused page       |
| any other name | none                                     | The access-refused page       |

### Settings

The defaults suit the local stack. The ones you might change:

| Setting                       | Default                                                           | What                                                                                                                                           |
| :---------------------------- | :---------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                        | `3000`                                                            | The port this service listens on: set `3002` locally                                                                                           |
| `EXTERNAL_BASE_URL`           | `http://localhost:3002`                                           | The address people use, for the sign-in callback                                                                                               |
| `BACKEND_DEVELOPMENT_TOKEN`   | none                                                              | The backend's shared development token. Local only: put it in `.env`                                                                           |
| `BACKEND_URL`                 | `http://localhost:3001`                                           | The backend                                                                                                                                    |
| `FRONTEND_URL`                | `http://localhost:3000`                                           | The reader's site, where a card is previewed, and which a published card's confirmation links to                                               |
| `EDIT_THE_PACK_ENABLED`       | `false`                                                           | Whether editors can edit the rest of the pack, and an admin switch it on. Turn it on in the backend and the frontend first                     |
| `FIND_AN_IDEA_ENABLED`        | `false`                                                           | Whether "Find an idea" is on: the filter lists, and the values editors give a card. Turn it on in the backend first                            |
| `OIDC_DISCOVERY_URI`          | `http://localhost:8180/entra/.well-known/openid-configuration`    | The sign-in provider                                                                                                                           |
| `SESSION_LIFETIME_MS`         | 8 hours                                                           | How long a session lasts before sign-in is needed again                                                                                        |
| `SESSION_REVOCATION_CACHE_MS` | `60000`                                                           | How long to keep the backend's answer to whether an admin ended a person's sessions                                                            |
| `SESSION_CACHE_ENGINE`        | `memory` with `npm run dev`, `redis` with `npm start`             | Where sessions are kept                                                                                                                        |
| `UPLOADER_FORM_ACTION`        | `http://localhost:7337` with `npm run dev`, none with `npm start` | The local CDP uploader, which the content import form posts to. Local only: refused in CDP, where uploads go through this service's own domain |
| `SERVICE_DISPLAY_NAME`        | `Innovation Hub admin`                                            | The service's name in every page's header and title. The logs keep the service's ID                                                            |

All settings, with their descriptions, are in [src/config/config.js](./src/config/config.js).

## Pages and roles

Every page needs sign-in, except `/health`, `/robots.txt`, sign-in and sign-out, `/privacy`,
`/cookies` and `/access-refused`. Each page needs one of the roles below, checked on the server,
and the backend checks the role again on every write. Someone with none of them sees the
access-refused page. Readers use the frontend, not this service, so someone who reads and also
works here needs both roles.

| Pages                                                             | Role                    | What                                                                                                                |
| :---------------------------------------------------------------- | :---------------------- | :------------------------------------------------------------------------------------------------------------------ |
| `/`                                                               | Admin, Author or Editor | The admin home, linking to what each role can do                                                                    |
| `/sessions`                                                       | Admin                   | End a person's sessions in every service                                                                            |
| `/content`, `/content/import…`                                    | Admin                   | The kept content versions, importing a content package, and making a version active                                 |
| `/content/authoring`                                              | Admin                   | Switch card writing on                                                                                              |
| `/pack`, `/pack/{kind}/{key}` and the pages under it              | Editor                  | Finds, edits, checks, publishes and restores the rest of the pack. Only with `EDIT_THE_PACK_ENABLED` on             |
| `/review/{id}/parts`                                              | Editor                  | The parts of a card its form keeps as they are. Only with `EDIT_THE_PACK_ENABLED` on                                |
| `/content/editing`, `/content/copy`                               | Admin                   | The switch that opens editing and closes imports, and a full copy of the pack. Only with `EDIT_THE_PACK_ENABLED` on |
| `/filters`, `/filters/{filter}/{key}`                             | Admin                   | The lists readers filter the ideas by. Only with `FIND_AN_IDEA_ENABLED` on                                          |
| `/review/{id}/values`, `/review/without/{filter}`                 | Editor                  | What a card is about, and the published cards with a value missing. Only with `FIND_AN_IDEA_ENABLED` on             |
| `/organisations`, `/organisations/{id}`, `/organisations/people…` | Admin                   | The organisations authors write for, and the one each person writes for                                             |
| `/organisation`                                                   | Author or Editor        | Choose your own organisation, before your first card                                                                |
| `/cards`, `/cards/{id}…`                                          | Author or Editor        | Your cards: start one, write each section, check and send it, its history, delete a draft, discard a change         |
| `/review`, `/review/{id}…`                                        | Editor                  | Cards sent for review and published cards: return, place, approve, hide and show                                    |

An author sees and changes only their own cards: another author's card answers "Page not found".
An editor can open any card, and can correct the wording of one sent for review.

## Writing and reviewing playcards

A playcard is a curated idea: an experiment page in the pack. Authors write them here in a form,
editors review them, and an approved card is published at once, for every reader.

### Switching card writing on

Until an admin switches card writing on, at `/content/authoring`, the pack's experiments come
only from imported content packages: authors can write and send cards, and editors can read and
return them, but not approve them. Switching on carries every experiment of the active version
in as a published card, keeping its number, address and place. From then on the service's cards
are the pack's experiments, and an import keeps them whatever its package holds. **Switching on
cannot be undone.** Import the latest content first.

### Writing a card

1. An author starts a card at `/cards`. The first time, they choose their organisation.
2. The task list shows the card's sections. Each section's page saves as it goes, and says what
   each answer is for. A list, such as the figures or the quotes, offers one more blank row each
   time it is saved, so it works without JavaScript.
3. "Preview the card as readers will see it" opens the frontend's preview.
4. "Check and send" lists anything still missing. Once nothing is, "Send for review" sends it,
   and it cannot be changed while it is with an editor.

### Reviewing a card

At `/review` an editor sees the cards waiting for review, oldest first. On a card's page they
can preview it, read its history and answers, and correct its wording. Then:

- **Return it with comments:** the author sees the comments on their card, puts it right and
  sends it again.
- **Choose where it goes:** an area, and in a themes area its group and place; its drawing, from
  the pack's drawings, each named by the cards that use it; the people who inspired it (the
  inspiration page's lanes); and the cards it connects to. A published card in an area whose
  layout is fixed, such as a sequence, keeps its place.
- **Approve and publish:** the card gets the next free number and its address, and a new content
  version is published with it in place. The confirmation links to its page and its area.

### Changing, hiding and undoing

- **A change:** on a published card, "Change this card" starts a change. It is written, sent and
  reviewed as a new card is, while readers keep the published card. Approving it replaces the
  card at the same address. Until it is sent, its author or an editor can discard it from the
  task list, after a confirmation; the published card stays as it was.
- **Hiding:** on a published card's review page, an editor can hide it from readers, and show it
  again, each after a confirmation. While hidden, its page answers "Page not found". Shown
  again, it comes back at the same address and place. Hiding is on the review pages, so an
  admin who needs to hide cards also holds the Editor role.
- **Undoing:** every approval, placement and hide publishes a new content version. An admin can
  go back to the version before with "Make active" at `/content`. The cards keep their own
  state, so the next publish or import puts the latest cards back.

## Server-side Caching

We use Catbox for server-side caching. By default the service will use CatboxRedis when deployed and CatboxMemory for
local development.
You can override the default behaviour by setting the `SESSION_CACHE_ENGINE` environment variable to either `redis` or
`memory`.

Please note: CatboxMemory (`memory`) is _not_ suitable for production use! The cache will not be shared between each
instance of the service and it will not persist between restarts.

## Redis

Redis is an in-memory key-value store. Every instance of a service has access to the same Redis key-value store similar
to how services might have a database (or MongoDB). All frontend services are given access to a namespaced prefixed that
matches the service name. e.g. `my-service` will have access to everything in Redis that is prefixed with `my-service`.

If your service does not require a session cache to be shared between instances or if you don't require Redis, you can
disable setting `SESSION_CACHE_ENGINE=false` or changing the default value in `src/config/index.js`.

## Proxy

We are using forward-proxy which is set up by default. Services are automatically configured with the proxy environment variables when deployed.

Node.js 24 uses these variables to route outbound HTTP(S) requests through the proxy:

NODE_USE_ENV_PROXY=1
HTTPS_PROXY=...
NO_PROXY=...

No additional proxy configuration is required in the service.

## Local Development

### Setup

Install application dependencies:

```bash
npm install
```

### Git hooks

Install git hooks (optional)

```bash
npm run git:hooks
```

### Development

To run the application in `development` mode run:

```bash
npm run dev
```

### Production

To mimic the application running in `production` mode locally run:

```bash
npm start
```

### Npm scripts

All available Npm scripts can be seen in [package.json](./package.json)
To view them in your command line run:

```bash
npm run
```

### Update dependencies

To update dependencies use [npm-check-updates](https://github.com/raineorshine/npm-check-updates):

> The following script is a good start. Check out all the options on
> the [npm-check-updates](https://github.com/raineorshine/npm-check-updates)

```bash
ncu --interactive --format group
```

### Formatting

#### Windows prettier issue

If you are having issues with formatting of line breaks on Windows update your global git config by running:

```bash
git config --global core.autocrlf false
```

## Docker

### Development image

> [!TIP]
> For Apple Silicon users, you may need to add `--platform linux/amd64` to the `docker run` command to ensure
> compatibility fEx: `docker build --platform=linux/arm64 --no-cache --tag innovation-hub-admin`

Build:

```bash
docker build --target development --no-cache --tag innovation-hub-admin:development .
```

Run:

```bash
docker run -p 3000:3000 innovation-hub-admin:development
```

### Production image

Build:

```bash
docker build --no-cache --tag innovation-hub-admin .
```

Run:

```bash
docker run -p 3000:3000 innovation-hub-admin
```

### Docker Compose

A local environment with:

- Floci (replacing Localstack) for AWS services (S3, SQS)
- Redis
- MongoDB
- The sign-in stub
- This service, in production mode, on port 3000.
- A commented out backend example.

It does not run the backend. To work on the whole platform, use the backend's stack instead: see
[Local stack](#local-stack).

```bash
docker compose up --build -d
```

### Dependabot

We have added an example dependabot configuration file to the repository. You can enable it by renaming
the [.github/example.dependabot.yml](.github/example.dependabot.yml) to `.github/dependabot.yml`

### SonarCloud

Instructions for setting up SonarCloud can be found in [sonar-project.properties](./sonar-project.properties).

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and applications when using this information.

> Contains public sector information licensed under the Open Government license v3

### About the licence

The Open Government Licence (OGL) was developed by the Controller of Her Majesty's Stationery Office (HMSO) to enable
information providers in the public sector to license the use and re-use of their information under a common open
licence.

It is designed to encourage use and re-use of information freely and flexibly, with only a few conditions.
