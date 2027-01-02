# FestGrid Infrastructure Architecture

## Table of Contents

- [FestGrid Infrastructure Architecture](#table-of-contents)
  - [High-Level Overview](#high-level-overview)
  - [Architecture Diagram and Tech Stack](./architecture-diagram.md)
  - [1. Frontend](#1-frontend)
  - [2. Backend](#2-backend)
  - [3. Database](#3-database)
    - [Connection Pooling](#connection-pooling)
    - [Row Level Security](#row-level-security)
    - [Backups](#backups)
  - [4. Push Notifications](#4-push-notifications)
  - [5. Geolocation](#5-geolocation)
  - [6. Outbound Email](#6-outbound-email)
  - [7. Event Dedup](./7-event-dedup.md)
  - [8. Moderation Bridge](./8-moderation-bridge.md)
  - [9. Re-extract (moderation bridge)](./9-reextract-bridge.md)
  - [10. Capacity and plan limits](./10-capacity-and-plan-limits.md)
  - [11. Redrive the data-ingestion dead-letter queue](./11-ingestion-dlq-redrive.md)
  - [CI pipeline](./ci-pipeline.md)
  - [Note for the Future](#note-for-the-future)
