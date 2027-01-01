# High-Level Overview

The architecture is based on a serverless model using AWS for the backend, Vercel for the frontend, and Supabase for the database. This approach minimizes infrastructure management overhead and allows for a "pay-as-you-go" model that is highly cost-effective, especially in the early stages of the project.

```mermaid
graph TD
    subgraph User
        U[User's Browser]
    end

    subgraph Vercel
        V[Vercel]
    end

    subgraph "AWS (Serverless Backend)"
        subgraph API
            direction LR
            APIGW[Amazon API Gateway]
        end
        
        subgraph Processing
            direction TB
            L_API[Lambda: API Logic]
            L_Scrape[Lambda: Scraper]
            L_ApifyWebhook[Lambda: Apify Webhook]
            L_BDWebhook[Lambda: Bright Data Webhook]
            L_AI[Lambda: AI Processor, also decodes QR codes in post images behind a switch]
            L_Ingest[Lambda: Ingestor]
            L_Internal[Lambda: internal processing function]
            L_Notify[Lambda: Notifier]
        end

        subgraph Queues
            direction TB
            SQS_Scrape[SQS: ScrapingQueue]
            SQS_AI[SQS: AIProcessingQueue]
            SQS_Ingest[SQS: DataIngestionQueue]
        end

        subgraph Cron
            EventBridge[EventBridge]
        end

        S3_Backup["S3: nightly database dumps, 30-day retention"]
        S3_Labelled["S3: private labelled posts for the extraction eval (planned, not created yet)"]
    end

    subgraph "GitHub Actions"
        GHA_Backup["Production DB Backup: nightly and manual pg_dump"]
        GHA_Restore["Production DB Restore Test: restores the newest dump after each backup"]
        GHA_DedupExport["Dedup Review Export: manual, read-only evidence JSON for the AI reviewer"]
        GHA_DedupApply["Dedup Review Apply: manual; validate read-only, apply writes"]
        GHA_ExtractionEval["Extraction Accuracy Eval: non-blocking; replays a synthetic set, or scores a private labelled set live"]
    end

    subgraph "GitHub Issues"
        GH_Issues["dedup-escalate issues and the dedup-insight log"]
    end

    subgraph "Claude cloud session"
        AI_Skill["moderator-dedup-review skill: decides, escalates through GitHub issues, no production database credentials"]
    end

    subgraph External Services
        Supabase[Supabase (PostgreSQL)]
        FCM[Firebase Cloud Messaging]
        Gemini[Google Gemini API]
        ClaudeCLI["Claude CLI on the owner machine: layer 2 re-read, local operator tool only, no Lambda"]
        Geoapify[Geoapify]
        SES[Amazon SES]
        CW[CloudWatch alarms and SNS ops topic that e-mails the owner, prod only]
        Apify[Apify Actor API]
        BrightData[Bright Data Dataset API]
    end

    U --> V
    V --> APIGW
    
    APIGW --> L_API

    EventBridge -- daily at 03:15 UTC (cron) --> L_Scrape
    EventBridge -- prod only, every 5 minutes 04:30 to 05:55 UTC: daily discovery rebuild of the signed-out lists, after the scrape has settled --> L_Notify
    L_Notify -- builds the anonymous discovery lists --> Supabase
    L_Notify -- reads the queue depth only --> SQS_Ingest
    L_Scrape -- triggers async job (webhooks param) --> Apify
    L_Scrape -- polls/recovers (sweep) --> Apify
    EventBridge -- every 5 minutes: job sweep (expiry, queue promotion, re-admission, late Bright Data results, deletion of registration phones past event end + 1 day, blanking of stored post captions 30 days after their events end, display-flag healing and highlight recompute of active events, job-finished notices) --> L_Scrape
    L_API -- admits or queues a job, then starts it (async invoke) --> L_Scrape
    L_API -- subscription cap and job admission under a per-user row lock --> Supabase
    L_Scrape -- job phase hand-off, e.g. re-extract refresh then preview (async invoke, job id only) --> L_AI
    L_Scrape -- jobs, job attempts, queue promotion --> Supabase
    Apify -- webhook callback --> L_ApifyWebhook
    L_ApifyWebhook -- persists scraped posts to --> Supabase
    L_Scrape -- triggers async job (webhook endpoint) --> BrightData
    L_Scrape -- fetches one post (post chain: Bright Data first, then Apify) --> BrightData
    BrightData -- webhook callback --> L_BDWebhook
    L_BDWebhook -- persists scraped posts to --> Supabase
    L_BDWebhook -- checks an empty result --> BrightData
    L_BDWebhook -- re-queues a failed profile --> SQS_Scrape
    L_Scrape -- enqueues --> SQS_Scrape
    L_API -- triggers async job (on-demand backfill) --> Apify
    L_API -- enqueues (on-demand, new account) --> SQS_Scrape
    SQS_Scrape -- triggers --> L_Scrape
    L_Scrape -- persists scraped posts to --> Supabase

    L_API -- selectPostsForExtraction --> SQS_AI
    SQS_AI -- triggers --> L_AI
    L_AI -- uses --> Gemini
    L_AI -- enqueues --> SQS_Ingest

    SQS_Ingest -- triggers --> L_Ingest
    L_Ingest -- writes to --> Supabase
    L_API -. sync invoke, off by default .-> L_Internal
    L_AI -. sync invoke, off by default .-> L_Internal
    L_Ingest -. sync invoke, off by default .-> L_Internal

    L_API -- interacts with --> Supabase
    L_API -- sends to --> FCM
    L_API -- sends to --> SES
    L_Scrape -- job-finished push (5-minute sweep) --> FCM
    L_Scrape -- job-finished mail to a moderator owner --> SES
    L_Scrape -- provider and posts-saved metrics --> CW
    L_API -- resolves location via --> Geoapify

    U -- loads map tiles from --> Geoapify

    GHA_Backup -- pg_dump over the session pooler --> Supabase
    GHA_Backup -- uploads the dump --> S3_Backup
    S3_Backup -- newest dump --> GHA_Restore
    GHA_Restore -- read-only row and object counts --> Supabase
    GHA_DedupExport -- read-only evidence queries, READ ONLY transaction --> Supabase
    GHA_DedupApply -- validate: read-only; apply: guarded merges (rejects exist but are off until the owner switches them on), write role --> Supabase
    AI_Skill -- dispatches the export, reads its report from the job log --> GHA_DedupExport
    GHA_ExtractionEval -. live path only, when the secrets are set: reads the labelled set .-> S3_Labelled
    GHA_ExtractionEval -. live path only: paced extraction calls .-> Gemini
    ClaudeCLI -. "local only: reads via backup_ro, writes answer files, the apply runs through the data-script harness" .-> Supabase
    AI_Skill -- dispatches validate; apply only when the owner says so --> GHA_DedupApply
    AI_Skill -- opens and closes labelled issues --> GH_Issues
```

