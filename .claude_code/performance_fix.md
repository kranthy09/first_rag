Performance Diagnosis
Critical (causing the 2-3s delays)
#1 — Frontend runs next dev in production
frontend/Dockerfile line CMD ["npm", "run", "dev"] — next dev compiles each page on demand, on first visit. That's the 2-3 second pause on every navigation — Next.js is compiling the route's TypeScript + JSX into JS at request time.

#2 — Backend runs uvicorn --reload
docker-compose.yml line command: uvicorn app.main:app ... --reload — --reload polls the filesystem for file changes on every request using watchfiles. Adds ~50-200ms to every API call.

Fix Plan (prioritized)
Tier 1 — Do now (fixes the 2-3s issue completely)

1. Switch frontend to production build

frontend/Dockerfile:

FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build # ← compile once at build time
EXPOSE 3000
CMD ["npm", "run", "start"] # ← serve pre-compiled output 2. Remove --reload from uvicorn

docker-compose.yml:

command: uvicorn app.main:app --host 0.0.0.0 --port 8000

# drop --reload entirely

These two changes alone will make the app feel instant on navigation.

Tier 2 — Noticeably faster data loading 3. Prefetch data on sidebar hover / link prefetch

Currently every page waits until mount to start fetching. Add prefetch to Next.js <Link> (already default) but also preload data via router.prefetch() on hover in the Sidebar.

4. Client-side data cache with SWR

Install swr (npm i swr). Replace useEffect + fetch patterns in all pages with useSWR. This gives:

Automatic deduplication (same key won't fetch twice in parallel)
Stale-while-revalidate (shows cached data instantly, refreshes in background)
Shared cache across components (navigate away and back — instant)
Example: listDocuments called in both /documents page and /chat page — with SWR, the second call returns cached data with 0ms latency.

5. Parallel data loading in chat page

frontend/src/app/chat/[id]/page.tsx already uses Promise.all([getSession, listDocuments]) — good. But /chat/page.tsx also does this sequentially in effect. Move to SWR so it's warm from prior visits.

Tier 3 — Structural (convert to Server Components) 6. Convert list pages to Server Components

/documents/page.tsx and /chat/page.tsx are "use client" and fetch on mount. Convert them to async Server Components — Next.js fetches data on the server before sending HTML, eliminating the client-side waterfall entirely:

// No "use client", no useEffect
export default async function DocumentsPage() {
const docs = await listDocuments(); // server-side, runs before HTML is sent
return <DocumentsClient initialDocs={docs} />;
}
The interactive parts (upload card, polling, toasts) become thin client components receiving initialDocs as props.

7. Add HTTP cache headers on backend GET endpoints

GET /documents and GET /sessions responses can carry Cache-Control: private, max-age=10 — browser caches the list for 10 seconds, making back-navigation instant.

Tier 4 — Infrastructure 8. Raise memory limits or remove caps

deploy.resources.limits.memory: 512m on the web service is tight for Next.js. Under memory pressure Node.js GC runs more aggressively. Set to 1g or remove the cap in dev.

9. Add Redis response caching on hot backend routes

For GET /sessions/{id} (fetched on every chat page load), cache the session+messages in Redis with a 30s TTL, invalidating on new message. Avoids DB query on repeat visits.

Priority order

# Change Effort Impact

1 next build && next start in Dockerfile 2 min Eliminates 2-3s delay
2 Remove --reload from uvicorn 1 min -100ms per request
3 Add SWR for client data caching 2 hrs Back-nav instant
4 Server Components for list pages 4 hrs -1 full round trip
5 HTTP cache headers on GET routes 1 hr -200ms repeated nav
6 Raise memory limits 1 min Stability
7 Redis session cache 3 hrs Fast chat load
Approve this plan and I'll implement Tier 1 + 2 immediately, then proceed through the tiers.

After "Run Analysis" in the chat session, save the run analysis and keep in that chat history tagged as heading fit analysis and heading Doc generation so that user can see in past chat history conversation, current design is not displaying the analysis or generated doc, while nagivating to other parts of app they are getting esared from the UI. maintian them in chat history.

In generation view, beautify the preview of file make it more professional and feel confidential, all markdowns are displayed with professional look and confidential feel.

In chat session, on click on "fit analysis"
it is conidering as resumes will only be incoimg documents templates, jd will be from sources, build the fit analysis generic so that templates are source of truth, patterns, fit analysis is carried on sources with respect to templates, either sources and templaets can be resumes or FRDs or any document with templates and sources such that sources are fit analysed with templates and doc generation is similar generate document with respect templates and save fit analysis and doc generation on chat history to persis long term.

Add celery tasks to manage in flower.