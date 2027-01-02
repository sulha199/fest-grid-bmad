# Apify actor costing and facts
 In apify, actually they are providing platform, but then there are ones(individual or apify themselves) who provide actors(actor is the engine to do the scrapper service). When we do scraping, we pay that actor provider with the credit. So, its not a direct payment to Apify. 

 There are like actors store where we could choose any actor we want to use with different purpose, pricing, input params, and output format. 

 ## Actors
 ### apify/instagram-api-scraper
 https://apify.com/apify/instagram-api-scraper

 #### Runs
 ##### C95Ul1wq7rrHR0lqb
 duration 57 s

 Input
 ```
 {
  "addParentData": false,
  "directUrls": [
    "https://www.instagram.com/pakuwonmall.jogja/"
  ],
  "onlyPostsNewerThan": "2026-08-06",
  "resultsLimit": 10,
  "resultsType": "posts",
  "searchLimit": 1,
  "searchType": "hashtag"
}
```
Cost
```
This Actor is paid per event. You aren't charged for Apify platform usage, but only a fixed price for specific events.
Result

10

$0.023

Actor start

1

$0.001

Search result

0

$0.00

Add-on: Date filter

10

$0.013
```
Output
(raw output removed)
##### wgmpjNjwPFsB3NOCc
Duration 31 s
Input
```
{
  "directUrls": [
    "https://www.instagram.com/pakuwonmall.jogja/"
  ],
  "resultsType": "posts",
  "resultsLimit": 3,
  "searchType": "hashtag",
  "addParentData": false
}
```
Cost
```
This Actor is paid per event. You aren't charged for Apify platform usage, but only a fixed price for specific events.
Result

3

$0.0069

Actor start

1

$0.001

Search result

0

$0.00

Add-on: Date filter

0

$0.00
```
Output
(raw output removed)

### apify/instagram-post-scraper
https://apify.com/apify/instagram-post-scraper

#### runs
##### iN1gjZkxpGijhLfka
2026-08-13 13:27
duration 1 m 15 s
Input
```
{
  "dataDetailLevel": "basicData",
  "onlyPostsNewerThan": "2026-08-06",
  "resultsLimit": 10,
  "skipPinnedPosts": true,
  "username": [
    "https://www.instagram.com/pakuwonmall.jogja/"
  ]
}
```
Cost
```
This Actor is paid per event. You aren't charged for Apify platform usage, but only a fixed price for specific events.
Post

10

$0.017

Post details

0

$0.00

```

Output
(raw output removed)

### sones/instagram-posts-scraper-lowcost
 https://apify.com/sones/instagram-posts-scraper-lowcost/pricing

#### Runs
##### 2nycMV00ieovGET17
2026-08-13 13:12
duration 5 s

Input
```
{
  "newerThan": "2026-08-06T13:07:24+07:00",
  "postsPerProfile": 10,
  "proxy": {
    "useApifyProxy": true
  },
  "usernames": [
    "jogjaexpocenter"
  ],
  "delayBetweenProfiles": 250,
  "delayBetweenRequests": 500,
  "maxRetries": 3,
  "maxConcurrentProfiles": 10
}
```
Cost
```
This Actor is paid per event. You aren't charged for Apify platform usage, but only a fixed price for specific events.
post

10

$0.003

Actor Start

1

$0.005
```
Output
(raw output removed)

### https://apify.com/instagram-scraper/fast-instagram-post-scraper
#### Runs
##### VaN5GXxhVPSVwETxb
2026-08-13 13:20
duration 7 s
Input
```
{
  "instagramUsernames": [
    "pakuwonmall.jogja"
  ],
  "recent": "2026-08-06",
  "postsPerProfile": 10,
  "retries": 3
}
```
Cost
```
This Actor is paid per event. You aren't charged for Apify platform usage, but only a fixed price for specific events.
result

7

$0.007

Processing Fee (Filtered Items)

3

$0.00237

Restricted profile

0

$0.00

Actor Start

1

$0.00005
```
Output
(raw output removed)

### https://apify.com/igview-owner/instagram-post-viewer    