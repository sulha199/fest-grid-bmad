---
backlog_id: IDEA-001
title: "Retry AI extraction on n+1 carousel slides when schedule count falls short"
captured: 2026-09-04
---

there is improvement needed on prompt/flow to extract event.

on the following apify data item, there is a post where the event scheduled are stored in each n+1 slide of image rather than first image. Those schedules are also not mentioned in caption.

in our prompt, it should also return something like:
- minimum extracted schedules count (number)
- expected schedule names (string[]) -> this is the tricky part since there could be word-drift/difference

if the returned schedules doesn't fulfil those, then we should trigger another ai-extraction on n+1 image one by one until the conditions met. Or is there any better mechanism to guess whether we should trigger n+1 agent call? Or should we just process the images and skip the token-effiency?

---

apify post data

(raw output removed)

--- 

expected minimum events schedule, ignore the harga_tiket:
- nama_event -> event_name
- tanggal_mulai -> event start date
- lokasi -> location name

```json
[
  {
    "nama_event": "Fun Run With Bhipa",
    "tanggal_mulai": "2026-09-05",
    "lokasi": "Kota Yogyakarta",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Merbabu Trail Run 2026",
    "tanggal_mulai": "2026-09-05",
    "lokasi": "Magelang",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "IB RUN 2026",
    "tanggal_mulai": "2026-09-05",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "TNI Run 2026",
    "tanggal_mulai": "2026-09-06",
    "lokasi": "Kota Yogyakarta",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "ASEAN Fun Run",
    "tanggal_mulai": "2026-09-06",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Merapi Performance Training",
    "tanggal_mulai": "2026-09-13",
    "lokasi": "Klaten",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "SiBakul Jogja Sport Fest",
    "tanggal_mulai": "2026-09-13",
    "lokasi": "Kota Yogyakarta",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "SewondeRun",
    "tanggal_mulai": "2026-09-13",
    "lokasi": "Bantul",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "VET FUN RUN 2026",
    "tanggal_mulai": "2026-09-13",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Prambanan Color Run Festival 2026",
    "tanggal_mulai": "2026-09-20",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Dewi Mlayu Ndeso 2026",
    "tanggal_mulai": "2026-09-20",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Fun Run FARMASI CUP 2026",
    "tanggal_mulai": "2026-09-20",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Jogja Run'nshine 2026",
    "tanggal_mulai": "2026-09-20",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "UGM Trail Run 2026",
    "tanggal_mulai": "2026-09-26",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Kotabaru Run",
    "tanggal_mulai": "2026-09-26",
    "lokasi": "Kota Yogyakarta",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Malyabhara Fun Run 2026",
    "tanggal_mulai": "2026-09-27",
    "lokasi": "Kota Yogyakarta",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Malioboro Run 2026",
    "tanggal_mulai": "2026-10-04",
    "lokasi": "Kota Yogyakarta",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "PLN Electric Run 5K Series",
    "tanggal_mulai": "2026-10-11",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "RSIH Mlayu Mlayu",
    "tanggal_mulai": "2026-10-11",
    "lokasi": "Kota Yogyakarta",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Biosferun 2026",
    "tanggal_mulai": "2026-10-17",
    "lokasi": "Kulon Progo",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "CHICKEN & EGG RUN 2026",
    "tanggal_mulai": "2026-10-18",
    "lokasi": "Kota Yogyakarta",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "FMIPA FUN RUN 2026",
    "tanggal_mulai": "2026-10-18",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "M Power Run 2026",
    "tanggal_mulai": "2026-10-24",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "MINING RUN 2026",
    "tanggal_mulai": "2026-10-24",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Pink Ribbon Run 2026",
    "tanggal_mulai": "2026-10-25",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "K24 Healthy Run",
    "tanggal_mulai": "2026-10-25",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Erafone Run 2026",
    "tanggal_mulai": "2026-10-31",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "HIMIKA Fun Run 2026",
    "tanggal_mulai": "2026-11-01",
    "lokasi": "Bantul",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Jungwok Sunset Run 2026",
    "tanggal_mulai": "2026-11-07",
    "lokasi": "Gunungkidul",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Sembada RUN 2026",
    "tanggal_mulai": "2026-11-08",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Lari Lingkar Merapi",
    "tanggal_mulai": "2026-11-14",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Borobudur Marathon",
    "tanggal_mulai": "2026-11-15",
    "lokasi": "Magelang",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Mataram Legacy Run",
    "tanggal_mulai": "2026-11-22",
    "lokasi": "Kota Yogyakarta",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "FUN RUN 5K FACTION 2026",
    "tanggal_mulai": "2026-11-22",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "UGM Run Fest 2026",
    "tanggal_mulai": "2026-11-22",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Kulon Progo Half-Marathon 2026",
    "tanggal_mulai": "2026-11-29",
    "lokasi": "Kulon Progo",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Prambanan Heritage Run 2026",
    "tanggal_mulai": "2026-11-29",
    "lokasi": "Sleman",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Siksorogo Lawu Ultra",
    "tanggal_mulai": "2026-12-04",
    "lokasi": "Karanganyar",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  },
  {
    "nama_event": "Yogyakarta City 10k Race 2027",
    "tanggal_mulai": "2027-01-10",
    "lokasi": "Kota Yogyakarta",
    "harga_tiket": "Cek bio Instagram @laridijogja"
  }
]

```

## Board note (moved verbatim from backlog.yaml, 2026-11-02)

value: 3-6l delivers the same outcome within the Gemini 500-RPD budget — IDEA-001 retries n+1 slides per post, multiplying requests against that ceiling, while 3-6l is one batched request regardless of slide count. Rival designs, not a supersession: only one gets built, so this is a value skip and §9.2 never reopens it on price. Ruled at the 2026-09-11 human checkpoint. Original reason follows. Instagram carousels sometimes carry schedules on slide 2+ and not in the caption. Proposes the prompt also return expected schedule count/names to trigger a follow-up pass. Open question: heuristic vs always processing all images. Not implemented — no such mechanism in apps/backend/src/lib/ai-processor.
