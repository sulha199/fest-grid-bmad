---
title: Privacy Policy
lastUpdated: 2026-12-30
---

This policy explains what personal data FestDaily ("we", "us") collects, why, who receives it and what choices you have. It is written with Indonesia's Law No. 27 of 2022 on Personal Data Protection in mind. Our [Terms of Service](/terms) apply to your use of FestDaily.

## 1. Data you give us

- **Account.** When you sign in with Google we receive your name, email address and profile picture link. We never receive your Google password.
- **Your choices and activity.** Favorites, events added to your calendar, followed accounts (moderators only), account votes, saved locations (name, coordinates and radius), reports, corrections, links to posts you send us for AI-assisted correction, widgets and their domains, settings, and AI filters you saved earlier, including the text you typed (creating new ones is paused), and your Scout filters. A Scout filter has up to five parts: event type, category, keyword (text you type), time and place. A place you pick by hand is stored with its label, point and radius. If you choose "my location now", we store only that choice, never your position. Each Scout filter also holds one yes or no: whether you asked, with its bell, to be told about new events that match that filter. When you ask to be told when an announced feature is ready, we store which feature it is and when you asked. Turning on the bell of a filter records that request in the same way; notifications are a planned PRO feature and nothing is sent yet.
- **Viewed history.** While "Keep viewing history" is on (it is on by default), we record which events you open and a reading level for each one (0 when you open it, 1 after you leave it open on screen for at least 5 seconds, 2 after 10 seconds on screen; never the exact time), so you can find them again on the Viewed history page. Other users cannot see it, and the Viewed history page is left out of session replay, but the usage analytics described in section 2 can still record that you opened an event page. You can turn it off on the Privacy settings page and delete it there or on the Viewed history page. If you have turned on the personal Discover order (section 4), these entries are also used to order your Discover list.
- **Personal Discover order.** Personalization is off until you choose it, on the screen you see after signing in (which asks you to pick the order, with nothing preselected) or on the Privacy settings page, and only if you confirm that you are 18 or older. While it is on, we also store: the ordered lists of events we prepared for you; the events you marked "Not interested"; which events the Discover list has loaded for you; and on which recent days you opened that list.
- **Your consent record.** When you accept the Terms of Service, and when you turn personalization on or off, we store which choice it was, the version of the documents at that time and the time (and the time you turned personalization off). We do not ask for or store your birth date or age; we store only that you confirmed you are 18 or older when you turned personalization on. If you pick the general order on the screen after signing in, we keep only the setting that personalization is off.
- **Time zone.** Taken from your browser when you are signed in.
- **Gemini API key (moderators only).** Stored encrypted. We show you only its last four characters.

## 2. Data collected automatically

- **Usage analytics.** Only if you agree, we use PostHog, whether you are signed in or not. We ask with a banner; until you agree, and if you decline, nothing is sent to PostHog, no session is recorded and every feature still works. Your answer is kept in this browser, so another browser asks again. You can change it at any time on the Privacy settings page, or with "Analytics choice" in the menu when you are not signed in. When you decline after agreeing, recording stops and PostHog's data in your browser is removed; what was recorded before stays with PostHog until you ask us to delete it. When you agree, it records pages visited, clicks, device and browser details, IP address and the approximate location derived from it, and actions such as applying filters, including the words you search for. It may record a replay of your session. Contact numbers you reveal are excluded from analytics and replay. Once you sign in, this data is linked to your account identifier. When you sign out, this browser gets a new anonymous identifier and a new session, so what you do afterwards is not linked to your account. What was recorded while you were signed in stays linked to it. A FestDaily widget that another website embeds uses no analytics. For the Discover list it records the position of a card you saw or saved and the kind of order it came from, not the content of your list, and that you turned personalization off. To measure whether the personal order helps, PostHog may place a signed-in user in a comparison group that sees date order instead. When you open, join or leave the waiting list for a feature marked "coming soon", it records three events (coming_soon_opened, coming_soon_subscribed, coming_soon_unsubscribed) with the feature, the place on the screen where it happened and an interest score, but not the content of any filter.
- **Abuse protection and logs.** Our servers keep technical logs. To limit abuse we keep a scrambled (keyed hash) form of your IP address for a few days.
- **Your current location.** Only if you allow your browser to share it. It is used on your device to show distances. It is sent to our server when you filter events near your position, which we do not save (your position is never stored in a Scout filter), and also when your Scout list is read and a filter uses "my location now", which we do not save either, and with the request for the Discover list when your browser already allows it, to put nearby events first when a list is built, which we also do not save (a list prepared for you with it keeps its order), and when you use it to set a saved or default location: then we look up the address with Geoapify, keep the lookup result in a cache and, if you save it, store the location in your account. When your browser already allows it and a Scout filter uses "my location now", opening or returning to the Scout page can read your position again without a tap when the last one is more than 10 minutes old; the newer position is also used by Discover and for distances.
- **Notifications (moderators only).** If you turn on push notifications, we store your device's notification token.

## 3. Data from public social media posts

We collect public posts from public accounts that our moderators follow, including the account name, bio, post text, images and links. We also fetch a single public post when a moderator sends us its link. We extract event information with Google Gemini, and use it to check what kind of account an account is and where it usually posts from. Our team also re-checks and corrects events with Anthropic's Claude, uses it to extract events our automatic processing could not complete, and uses it to help decide moderation items such as reports, account types and default locations. This can include personal data of organizers and of people shown or named in posts. We limit it as follows:

- Faces detected in images are blurred by default before the image is sent to Gemini in automated processing and before we store a thumbnail. Detection can miss faces. When our team re-checks an event, or uses Claude to read a post our automatic processing could not complete, the original images may be used. If our moderators turn on image storage for an account, original images of posts collected through it are stored without blurring.
- A phone or WhatsApp number that an organizer publishes for registration becomes a contact entry used only for that purpose, and the entry is deleted one day after the event ends. The same number can still be in the stored text of the post, see the next point. We try to remove other personal mobile numbers.
- The stored text of a post that is linked to events is deleted 30 days after the last of those events ends. Raw copies from our collection runs and copies of posts that failed processing are deleted 30 days after we collect them. Text of posts without a linked event or an event date currently has no automatic deletion period.

If your post, number, name or image appears and you want it removed, write to <festdailyapps@gmail.com>.

## 4. Why we use data

- To provide the Service you ask for: sign-in, your lists and settings, showing and filtering events, and your viewed history.
- To tell you when a feature you asked about is ready.
- To show you events that match your filters.
- To send moderators push notifications about new events from accounts they follow and about extraction jobs they started, and emails about their API key quota.
- To keep the Service secure and prevent abuse.
- To understand how the Service is used and improve it.
- To meet legal obligations.

**Personal Discover order.** For signed-in users who have turned personalization on, our servers order the Discover list, including its Today and Next 7 days filters, automatically:

- We use your favorites, calendar additions, viewed history, events you marked "Not interested", saved locations, your current location when your browser allows it, which events you were already shown, and the categories and types of those events.
- We do not use the accounts you follow, and we do not try to work out your age, gender, religion or political views. The religion and holiday categories do not raise other events in your list. Health is different: events about health that you save can raise other health events in your list, so the personal order can reflect your interest in health. This is why you choose it yourself and confirm that you are 18 or older.
- The calculation runs on our own servers. No AI provider takes part in it and your list is not sent to anyone. If you opened the list often recently, we may prepare it once a day ahead of time.
- It only changes the order in which public events are shown. Search and other filters do not use it.
- You can turn it off or reset it on the Privacy settings page. When it is off, or if you never turned it on, you get the general order described below.

Visitors who are not signed in, and signed-in users who have not turned personalization on, get the general order: a list of public events that is not based on your interests or your history of actions. Events this device has already shown move down: your device remembers which events the list has shown (section 6) and sends that short record with the request for the list; we use it to order that answer and do not store it. Events near a location your browser shares can come first within a week.

For the personal order we rely on your consent, which you give by turning personalization on and can withdraw at any time by turning it off. In general we rely on performing our agreement with you, on our legitimate interests, on legal obligations and, where you give it (for example for usage analytics and session replay, location or push notifications), on your consent.

## 5. Who receives data

We do not sell your personal data. These providers process data to run the Service:

- **Google** for sign-in, the Gemini AI and push notification delivery (Firebase). Requests to Gemini are made with moderators' API keys, or with ours when no such key is available.
- **Anthropic**: our team uses Claude to re-check and correct events, to extract events our automatic processing could not complete, and to help decide, or decide, moderation items. Post text and images, public account details and the reason and text of reports (not who sent them) are sent to it.
- **Supabase** for the database and authentication.
- **GitHub** to run database backups and restore tests, and moderation tasks. Moderation data is encrypted in the task logs.
- **Amazon Web Services** for servers, file storage, email and key encryption.
- **Vercel** for website hosting.
- **PostHog** for analytics and session replay.
- **Geoapify** for maps and address search. Addresses and map positions you look up are sent to it, and results are cached.
- **Apify** and **Bright Data** to collect public posts. They do not receive your account data.

Some content is loaded from or opened on other services, which follow their own policies: an embedded Instagram post, Google Maps, Google or Outlook Calendar and WhatsApp. Adding an event to a calendar does not give us access to your calendar.

Moderators, and AI tools they run, can see reports, corrections and related information in order to review them. We may disclose data when the law requires it.

## 6. Cookies and storage on your device

- Cookies that keep you signed in, and short-lived cookies used during sign-in.
- A cookie that remembers your language.
- Your answer to the analytics question, in local storage.
- PostHog analytics cookies and local storage, only after you agree.
- Local storage for preferences such as the sidebar state and your answers to the install and location prompts.
- Local storage for your Scout list: the ids of the events that match your filters, your account identifier, a one-way fingerprint of the filters (not the filters themselves), the day and a version number. It holds no filter text and no place, it is removed when you sign out, and it is not kept at all while a filter uses your current location.
- Local storage for the Discover list in the general order: shortened identifiers (the first 8 characters) of the events the list has shown on this device, at most 2,000, the oldest removed first. It is sent to our server with the request for the list, used only to move those events down and not stored there. It is not removed when you sign out; clear this site's data in your browser to remove it.
- Service workers for push notifications and for caching the Instagram embed script.

You can block or delete these in your browser. Sign-in may then stop working.

## 7. How long we keep data

- Account data is kept while you have an account.
- Items you remove, such as a favorite, a followed account, a saved location or an API key, are deactivated and may remain in our database until you ask us to delete them.
- A request to be told when an announced feature is ready is kept until you turn its switch off, which deletes it, or until your account is permanently deleted. For the bell of a Scout filter, the request is kept while at least one of your filters has its bell on; when the last bell is turned off or its filter is deleted, the request is removed (a deleted filter that you restore brings its bell back).
- The Scout list kept on your device is replaced when it is refreshed and removed when you sign out; it is also dropped when your filters change, when the day changes and, for a filter that uses your current location, it is never kept. If your session ends without you signing out, the list can stay on your device until the Scout page is next opened. It is not shown to another account.
- A Scout filter you delete is removed from our database for good after 30 days. There is no self-service account deletion yet (section 10): when we permanently delete your account at your request, your filters are deleted with it.
- Viewed history entries are deleted 90 days after you last opened the event, together with their reading level. "Clear all" deletes the stored entries at once. Turning the history off stops new entries. This does not depend on any other setting.
- Personal Discover order (only if you turned it on): a prepared list is replaced when it is rebuilt. Turning personalization off deletes your stored lists, but keeps your "Not interested" choices and the record of events shown, so they apply again if you turn it back on. "Reset personalization" deletes the stored lists, the "Not interested" choices and that record; it keeps favorites, calendar and viewed history. The record holds at most the newest 2,000 events. Of the days you opened the list we keep only a recent week, and the time you last opened it. Apart from this, these records have no automatic deletion period while you have an account.
- Your consent record (the Terms acceptance and the personalization choice, with the document version and the time) is kept while you have an account; a permanent account deletion removes it with the account.
- Registration contact entries are deleted one day after the event ends.
- Stored text of posts linked to events is deleted 30 days after the last of those events ends. Section 3 names the text that has no automatic deletion period.
- Database backups are deleted after 30 days.
- Stored event images and server logs currently have no automatic deletion period.

## 8. Security

Data is sent over encrypted connections, API keys are encrypted at rest, and access is restricted. No system is completely secure. If a breach affects your data, we will notify you as the law requires.

## 9. Processing outside Indonesia

Our providers process data outside Indonesia, including in the United States.

## 10. Your rights

You may ask to access, correct, delete or receive a copy of your personal data, to restrict or object to its processing, and to withdraw consent. You can delete your viewed history yourself at any time (the Privacy settings page or the Viewed history page), and turn off or reset the personal Discover order (the Privacy settings page). There is no self-service account deletion or data export yet, so send your request to <festdailyapps@gmail.com> from your account's email address. We will answer within the time the law requires.

You may also complain to the competent data protection authority. Other laws that apply to you, such as the GDPR, may give you further rights.

## 11. Children

If you are under 18, use FestDaily only with the permission of a parent or guardian. A parent or guardian may ask us to delete a child's data.

## 12. Changes to this policy

When we change this policy in a material way, we ask you to accept the Terms of Service again on a screen, where you also confirm that you have read this policy, normally the next time you open the Service after the change. For an immaterial change, such as a typo or a clarification, we only update the date at the top of this page. This policy is provided in English and Indonesian. If the two versions differ, the Indonesian version prevails.

## 13. Contact

Privacy questions and requests: <festdailyapps@gmail.com>.
