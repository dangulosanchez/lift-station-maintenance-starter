# Lift Station Maintenance Starter

An Expo and React Native field app, a React admin panel, and a shared Express API backed by MongoDB. Staff use individual accounts. Both applications display the actions available to the signed-in account, and Express authorizes each request using current account data.

| Workspace | Responsibility |
| --- | --- |
| [Mobile](apps/mobile) | Assigned routes, ordered stops, per-station PM visits, and station search and history on iOS and Android. |
| [Admin](apps/admin) | Client and station lookup, PM history, technician assignments, daily route progress, and account management. |
| [API](apps/api) | Authentication, session storage, field routes, and a dedicated admin router under `/api/admin`. |
| [Contracts](packages/contracts) | Roles, permission names, shared access rules, and request data types used by both clients. |
| [Core](packages/core) | Route progress, next-visit selection, route limits, and periodic maintenance scheduling. |
| [Services](packages/services) | Typed route, station, and inspection endpoints for the admin and mobile clients. |

Route pages live in `apps/admin/src/pages/routes`. The API mounts separate admin and field routers from `apps/api/src/routes`, where route queries, dispatch, and visit recording are also defined. The clients supply their own authentication and transport for shared endpoints.

Station pages and the maintenance history UI live in `apps/admin/src/pages/stations`. The admin and field station routers in `apps/api/src/stations` share station details and serve their respective inspection history and recording workflows.

## Run locally

Use Node 22.18+, 24.3+, or 26+, npm, and a fresh database on a running MongoDB instance. For local development, a MongoDB server listening on `127.0.0.1:27017` works with the included example.

```sh
npm ci
cp apps/api/.env.example apps/api/.env
```

Set `MONGODB_URI` in `apps/api/.env` to your new database. For the initial account, also set `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, and `BOOTSTRAP_ADMIN_PASSWORD` in the ignored file or your process environment. Use a unique password of at least 12 characters.

```sh
npm run seed:admin
```

Remove the three `BOOTSTRAP_ADMIN_*` values from the environment file after seeding. The command provisions one protected administrator. Sign in to create additional users.

Run each service in its own terminal.

```sh
npm run dev:api
npm run dev:admin
npm run dev:mobile
```

Open the [local admin panel](http://localhost:5181). It proxies `/api` to port 4000. In the admin panel, register stations with names, locations, and optional station codes, then create a technician account for the mobile app.

Expo supports the iOS and Android simulators and Expo Go with SDK 58 support. For a physical phone on the same Wi-Fi network, start the API with `HOST=0.0.0.0 npm run dev:api` and open the app using Expo's current QR code. The app uses the Expo development host with API port 4000. Leave `EXPO_PUBLIC_API_URL` blank for this local workflow. Set it to a reachable HTTPS API base ending in `/api` for release builds. [Expo Go compatibility](https://expo.dev/go)

For deployment, build with `npm run build`, serve `apps/admin/dist` with a SPA fallback, and route `/api` on the same HTTPS origin to the built Express API. Set `NODE_ENV=production` and `ADMIN_ORIGIN` to that exact origin. Run the API with `npm run start -w @pm/api`. Pass through responses from `/api/admin/routes/events` without proxy buffering.

## Daily operations

- While helping a caller, open **Lift stations** and search by site name, address, or station code. Open the matching station for the latest visits, equipment, readings, checklist results, and notes. Use the history pagination to review older visits.
- Open **Routes** to see today's work by technician. The route overview shows completed stops and station visits, the last saved PM, and the next scheduled visit. Create a route with a service date, an assignee, and ordered stops. A stop can contain several stations.
- In the field app, open today's assignment and follow the recommended stop and station order. After each saved visit, continue directly to the next station or stop. You can also open a different station from the route overview. Record the monthly PM checklist at each visit. The station shows annual and biannual maintenance due for the visit, using the last recorded result for each task and 12- or 6-calendar-month intervals in Eastern time. An unverified status means the available history leaves a due date uncertain. Use the applicable checklist to record today's result. Each saved visit completes one station. A stop finishes when all of its stations have a saved visit, and a route finishes when all of its stops are complete.
- A technician can attach up to four photos from the camera or library. Photos save with the visit in MongoDB and appear in completed visits and station history for accounts with inspection read access. The mobile app compresses images before saving. If you deploy behind a reverse proxy, allow at least 6 MiB request bodies on the inspection endpoints.
- The admin revalidates the route view as the API streams saved-visit notifications. The standalone local database uses updates from the API process. If the MongoDB deployment supports change streams, notifications can also follow inspection inserts made by another API process.

## Dispatch changes and follow-ups

Open **Edit route** from a route’s detail page to change the assigned technician, date, or stops before work starts. Once a technician’s first visit reaches the server, dispatch can still rename stops and reorder upcoming stops. The assignment, date, recorded stops, and station membership are protected. Use **Copy route** to reuse an existing stop order on a new date.

When a station cannot be serviced, tap **Couldn’t service this station**, choose a reason, and add any useful notes or photos. An exception uses the same offline upload queue as a PM visit. The original route records that the technician attempted the visit, and PM completion counts include only work that was performed.

Open **Routes → Follow-ups** to review exceptions that have synced. From there, start a return route with the station already selected or record a resolution after the issue has been handled.

## Offline field visits

Sign in while connected and open each assigned route before leaving coverage. The phone keeps the route details it has loaded. An existing session can reopen its saved routes offline until that session expires. If the session expires, sign in again on the same account to resume uploading.

Checklist results, equipment readings, notes, and attached photos are saved on the phone as you work. **Save PM visit** puts the visit in the upload queue and advances to the next station. **Visit uploads** shows what is waiting, what needs attention, and what the server has received. Keep the app open when coverage returns to let it upload, or use **Sync now**. The admin panel updates when the server receives each visit and shows the time the technician recorded the work.

## Accounts and access

| Role | Default access |
| --- | --- |
| Administrator | Admin panel, account management, station registration, inspection history and entry, and route scheduling and monitoring. |
| Supervisor | Admin panel, station registration, inspection history and entry, and route scheduling and monitoring. |
| Technician | Assigned routes, station directory, and inspection history and entry. |
| Viewer | Station directory and inspection history. |

Each account can gain or lose specific permissions. An account manager can delegate permissions they already hold. The protected administrator and the currently signed-in account are locked against edits in the admin panel. Disabling an account invalidates its existing sessions, including if it is re-enabled later.

The admin uses an HTTP-only cookie with an origin check on writes. Mobile uses a separate bearer session stored with the native secure store. MongoDB stores hashes of session tokens and expiry times. Permission changes apply to the next API request. The clients also refresh visible access when they return to the foreground and when a request is denied.

| API | Access |
| --- | --- |
| `GET /api/health` | Public. |
| `POST /api/auth/{mobile,admin}/sign-in` | Public credentials endpoint. Admin sign-in also verifies admin panel access. |
| `GET /api/auth/{mobile,admin}/session` | Session for the matching application. |
| `POST /api/auth/{mobile,admin}/sign-out` | Revokes the matching session. |
| `GET /api/stations[/:id]` | Mobile session with station read access. |
| `GET, POST /api/stations/:id/inspections` | Mobile session with station read access and the respective inspection permission. History returns the 50 most recent entries. |
| `GET, POST /api/admin/stations` | Admin session with the respective station permission. |
| `GET /api/admin/stations/:id[/inspections]` | Admin session with station read access, plus inspection read access for history. History supports a cursor. |
| `GET /api/admin/routes[/:id]`, `GET /api/admin/routes/events` | Admin session with route and station read access. |
| `POST /api/admin/routes`, `GET /api/admin/routes/assignees` | Admin session with route management and station read access. |
| `GET /api/routes[/:id]` | Mobile session with route and station read access. Returns assigned routes only. |
| `POST /api/routes/:routeId/stops/:stopId/stations/:stationId/inspection` | Assigned mobile technician with route and station read access and inspection write access. |
| `GET, POST /api/admin/users`, `PATCH /api/admin/users/:id` | Admin session with account management access. |

## Maintenance audit trail

The API records initial account access, permission grants and revocations, activation changes, and route reassignments. No-op edits and unrelated route changes leave no success entry. Authenticated attempts that reach the audited write handlers can also record a denial, rejection, or failure with the actor and target IDs. Audit metadata is limited to role, permission, activation, and assignee changes.

An authorized database operator can find archived events in MongoDB's `audit_events` collection. For example, in `mongosh`:

```javascript
db.audit_events.find({ targetId: ObjectId("<account-or-route-id>") }).sort({ at: -1, _id: -1 }).limit(50)
```

Successful changes and their pending audit entries are saved together on the account or route. The API checks for pending entries at startup and every 10 seconds, copies them to the audit collection, and retries if archiving fails. This works on standalone MongoDB. Pending entries stay on their original documents until archived. The audit trail starts with changes made after this version is deployed.

## Verification

```sh
npm run typecheck
npm run build
TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm test
```

The MongoDB integration tests each create and drop their own uniquely named test database. Use a disposable MongoDB instance with test database access. Without `TEST_MONGODB_URI`, the test runner skips workflows that require MongoDB. The mobile test uses SQLite to verify that drafts, photos, and queued uploads survive reopening.

The admin uses semantic landmarks, visible keyboard focus, labeled controls, tables, live status messages, and a skip link. The field app uses React Native accessibility labels, roles, states, and scalable text. Native screen reader verification requires iOS VoiceOver and Android TalkBack.

## Sample maintenance checklist

The included checklist is sample data for testing routine, biannual, and annual visit workflows. Review and adapt its tasks and intervals for your equipment and site procedures before field use. Create sample stations and routes in a fresh database when evaluating the starter.
