# Overview

This project is a pnpm workspace monorepo utilizing TypeScript, designed to build a digital marketplace called "KS Team." The platform supports multi-role authentication, a comprehensive store with various product categories, a cart system with WhatsApp checkout, Instagram-style Reels, video content, and an admin dashboard for content management and analytics. The project aims to deliver a production-ready web application with a modern UI/UX, focusing on robust backend services and a dynamic frontend experience.

The business vision is to create a versatile and engaging digital marketplace, offering a wide range of digital products and fostering user interaction through features like video sharing and social posts. The project ambitions include expanding the product catalog, enhancing user engagement features, and providing a seamless e-commerce experience.

# User Preferences

I prefer to work iteratively, with clear, concise explanations. Ask before making major architectural changes or introducing new external dependencies. For any new features, prioritize a modular and scalable design.

# System Architecture

The project is structured as a pnpm workspace monorepo, separating deployable applications (`artifacts/`) from shared libraries (`lib/`). It uses Node.js 24, pnpm, TypeScript 5.9. The API server (`artifacts/api-server`) is built with Express 5, using PostgreSQL and Drizzle ORM for data persistence. Zod is used for schema validation, with API codegen handled by Orval from an OpenAPI spec, generating React Query hooks and Zod schemas.

**UI/UX Decisions:**
The "KS Team" web app features a Neon Glassmorphism dark theme with neon cyan, purple, and pink accents. It includes multi-role authentication, a dynamic store with search and filters, a cart system, an "About" section with animated profile cards, Instagram-style Reels feed, and a YouTube-like video player. The design prioritizes web compatibility, including web-safe alerts, push notifications, and adaptive layouts using `useWindowDimensions()`.

**Technical Implementations:**
- **Monorepo:** pnpm workspaces manage multiple packages, each with its own dependencies.
- **TypeScript:** Utilizes composite TypeScript projects with `tsconfig.base.json` for shared configurations, ensuring consistent type-checking across the monorepo.
- **API Server:** Express.js handles API routes, leveraging `@workspace/api-zod` for request/response validation and `@workspace/db` for database interactions.
- **Database:** Drizzle ORM with PostgreSQL, schema definitions in `lib/db`, and Drizzle Kit for migrations.
- **API Codegen:** OpenAPI 3.1 spec in `lib/api-spec` drives `orval` to generate API clients for React Query (`lib/api-client-react`) and Zod schemas (`lib/api-zod`).
- **Build System:** `esbuild` is used for bundling CJS modules.
- **Authentication:** JWT-based authentication for both clients and admins, with admin credentials hashed and stored server-side.
- **Video Player:** Custom YouTube-like video player with controls, like/unlike functionality, and landscape support.
- **Web Push Notifications:** Implemented using browser Notification API for cart additions and reply notifications.
- **Image/File Uploads:** Utilizes presigned URLs for direct uploads to object storage, avoiding server-side processing for large files. `imageUrl` stores object storage paths.
- **Posts Feature:** Instagram-like posts with image, audio, comments, and likes. Audio player supports 30-45s clip trimming. Interactive crop modal for post images.
- **APK Downloads:** Direct browser downloads for APKs, with server-side download count tracking.

**Feature Specifications:**
- **Store:** Categories (Software, Applications, XML, Assets, Files, Others), search, filters.
- **Cart:** Quantity management, WhatsApp checkout.
- **Admin Dashboard:** Product management, analytics, content moderation for posts and reels.
- **Reels:** Instagram-style feed with video playback, muting controls, and viewability tracking.
- **Profile:** Web-only circular image cropping for profile photos.
- **Application Store:** Dedicated section for APKs with upload (admin), download, and metadata management.
- **Comment System:** Threaded comments with one-level replies for Reels and Posts, including like functionality and notifications.
- **In-App Messaging:** 1-to-1 messaging between users and admins. Conversations list with last message preview, unread badges, and polling. Chat view with message bubbles, timestamps, read indicators. Users can message admins; admins can message any user. All endpoints authenticated via JWT. Features: photo/video sending (upload to object storage, render in bubbles with dynamic aspect ratio), voice recording bar (hold mic to record, sends .webm audio), single-tap message action menu (Unsend for own messages, "Remove for me" local-only delete), Instagram-style "Seen X minutes ago" (uses `readAt` timestamp). Real WebRTC voice/video calls with getUserMedia, RTCPeerConnection, STUN servers (4 Google STUN servers), ICE candidate exchange via polling with deduplication, hidden `<audio>` element for remote audio playback, and full call lifecycle (caller + callee with persistent streams). Call UI shows local/remote video for video calls, audio element plays sound for voice calls. Audio messages rendered with `<audio controls>` in chat bubbles.

# External Dependencies

- **Monorepo tool**: pnpm workspaces
- **Node.js**: 24
- **TypeScript**: 5.9
- **API Framework**: Express 5
- **Database**: PostgreSQL (via Replit's managed service)
- **ORM**: Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API Codegen**: Orval
- **Build Tool**: esbuild
- **Frontend Framework**: Expo (for web compatibility)
- **React Query**: For data fetching and caching in the React client.
- **Cloud Storage**: Object storage for images, videos, and APKs (accessed via presigned URLs).
- **ShimmerLoader Component**: `artifacts/ks-team/components/ShimmerLoader.tsx` — reusable animated shimmer placeholder for image loading states.

**Media Loading Patterns:**
- **Image resolution**: All images use direct `${API_BASE}/api/storage${objectPath}` URLs (302 redirect), NOT async resolve-url fetch. Applied consistently across store ProductCard, AppCard, PostCard, and product detail.
- **Image error fallback**: All Image components use `onError` to set `imageFailed`/`logoFailed` state, showing graceful fallback UI (category icons for products, broken-image icon for posts, android icon for app logos).
- **Image shimmer**: ShimmerLoader placed behind images (position: absolute) as loading placeholder, auto-hidden when image loads via `transition={200}`.
- **Video URL resolution**: Both `videos.tsx` VideoPlayerModal and `reels.tsx` InAppVideoPlayer use synchronous direct path resolution (no async fetch).
- **Video buffering**: Reels show cyan ActivityIndicator spinner during buffering (listening to `waiting`/`playing`/`canplay` events). Error state shows retry button with `load()` + `canplay` listener for recovery.
- **Video retry**: VideoPlayerModal uses `retryKey` state to force URL re-resolution on retry, avoiding dead-end null URL state.