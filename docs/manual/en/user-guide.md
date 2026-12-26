# WeAreHere user guide

Welcome. WeAreHere helps travelers, tour leaders, and tour organizations plan trips, keep a group together, and look after payments and memories.

> **Client app in development:** the Android/iOS app and a traveler website are not available yet. `apps/mobile` is a placeholder. This guide describes what you can do **on the platform**. When the client app ships, the same tasks will appear as screens. Integrators can use the [API appendix](#appendix-api-endpoints-for-integrators).

## Contents

1. [Who this guide is for](#1-who-this-guide-is-for)
2. [Create an account and sign in](#2-create-an-account-and-sign-in)
3. [Verify email or phone](#3-verify-email-or-phone)
4. [Organizations](#4-organizations)
5. [Plans and subscriptions](#5-plans-and-subscriptions)
6. [Create and publish a tour](#6-create-and-publish-a-tour)
7. [Groups and departures](#7-groups-and-departures)
8. [Book a tour and pay](#8-book-a-tour-and-pay)
9. [Live location and privacy](#9-live-location-and-privacy)
10. [Check-ins and checkpoints](#10-check-ins-and-checkpoints)
11. [Group chat and direct messages](#11-group-chat-and-direct-messages)
12. [Voice, video, and push-to-talk](#12-voice-video-and-push-to-talk)
13. [Driver Mode](#13-driver-mode)
14. [Memories and albums](#14-memories-and-albums)
15. [Reviews](#15-reviews)
16. [Complaints](#16-complaints)
17. [FAQ](#17-faq)
18. [Glossary](#18-glossary)
19. [Appendix. API endpoints for integrators](#appendix-api-endpoints-for-integrators)

## 1. Who this guide is for

| You are                     | You typically                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------- |
| Traveler                    | Register, book, join a group, share location only if you choose, chat, add memories, review |
| Tour leader                 | Subscribe to a plan, publish tours, open departures, run the live trip                      |
| Organization owner or admin | Create an organization, invite members, publish organization tours                          |

Every new account starts as a traveler (`TOURIST`). A platform admin grants the tour-leader role when you are ready to publish leader-owned tours.

## 2. Create an account and sign in

1. Register with an email address **or** a phone number in international form, for example `+989121234567`.
2. Choose a password of at least 10 characters.
3. Add the display name other people will see.
4. Optionally set language (`fa`, `ar`, `en`, …) and time zone (`Asia/Tehran`).
5. Sign in with the same email or phone and password.

You receive a short-lived access token and a refresh token. If a refresh token is reused, the session family is revoked. You can list sessions and sign out of one device or every device.

> **Tip:** Keep your password private. WeAreHere staff will not ask you to send it.

## 3. Verify email or phone

New accounts start as pending verification.

1. Request a verification code for email or phone.
2. Enter the 6-digit code before it expires.
3. After confirmation, the account becomes active.

> **Note:** Live email and SMS delivery is not connected yet. In local development, operators can read mock codes from the verification outbox. You will not receive a real message until a delivery provider is added.

## 4. Organizations

An organization is a company, club, or agency that runs tours.

1. Create an organization. You become its owner.
2. Invite people who already have WeAreHere accounts.
3. The invitee accepts the invitation.
4. Owners and admins can update the organization and manage members.

A platform admin may later mark the organization as verified. Verification is a platform review, not something you toggle yourself.

## 5. Plans and subscriptions

Leaders and organizations need an active plan before they can publish tours within plan limits.

1. Browse active plans. Seeded examples are Leader Starter and Organization Standard.
2. Start a subscription as a tour leader, or as an organization if you manage one.
3. If the plan price is zero, the subscription activates immediately.
4. If the plan is paid, complete checkout. Paid upgrades and renewals also need checkout.
5. You can cancel immediately or at the end of the period.

Plan limits live on the plan itself, for example maximum published tours and maximum group size. Voice, video, and PTT can also be plan features.

## 6. Create and publish a tour

Leaders create tours they own. Organization owners and admins create tours owned by the organization.

1. Choose a category, such as Hiking, Cultural, or Adventure.
2. Add title, summary, description, time zone, duration, difficulty, price, and capacity.
3. Set the meeting point with coordinates and an address.
4. Add ordered stops and one or more schedules.
5. Save the tour as a draft.
6. Publish it when the details are ready.

Public discovery shows **published** tours only. You can search by category, text, date, and price.

Edits after publication are limited so active bookings stay valid. You can archive a tour that has no active bookings. Platform admins can suspend a tour, which hides it from discovery.

> **Warning:** Maps currently use sandbox geocoding. Live Neshan, Balad, Mapbox, and Google credentials are not configured.

## 7. Groups and departures

A group is one departure: a date, a capacity, and the people who will travel together.

1. Create a group on a tour you manage.
2. Open the group so travelers can book.
3. Assign a primary leader and optional co-leaders.
4. When the trip begins, start operations. When it finishes, end operations.

Private group details and member lists are visible only to leaders, members, and people who manage the tour.

## 8. Book a tour and pay

1. Choose a published tour and an open group.
2. Reserve seats for yourself and any companions. Capacity is checked atomically, so the group cannot be overbooked.
3. If the tour is free, the booking is confirmed immediately.
4. If the tour is paid, start checkout and complete payment.
5. You can cancel a booking. Seats are released. A captured payment can be refunded.

> **Note:** Payments currently use sandbox adapters, not live Zarinpal, IDPay, or Stripe. Unpaid reservations stay held until they are canceled. Automatic expiry of unpaid bookings is not implemented yet.

## 9. Live location and privacy

Location sharing is **off until you turn it on**.

1. Join the tour group.
2. Grant location consent for **that group only**.
3. Pause sharing if you need a break. Resume when you are ready.
4. Revoke consent to stop sharing.

The platform accepts live points only while the leader has started operations and the trip is inside its time window. Other groups cannot see your location. You can review and delete your own location history. Old history is removed by the retention policy.

> **Tip:** Leaders see consented members on the group map, plus the meeting point, stops, and checkpoints. If you never grant consent, you can still travel with the group; you simply do not appear as a live point.

## 10. Check-ins and checkpoints

Leaders add checkpoints, or create them from tour stops.

1. When you reach a checkpoint, check in manually or by proximity.
2. Leaders review attendance for the group.
3. Leaders can set a geofence or route-deviation rule and acknowledge alerts.

Default checkpoint radius is configurable by operators. Proximity check-in uses your shared location, so consent and an open tour window still apply.

## 11. Group chat and direct messages

1. Open the group conversation for a tour group you belong to.
2. Send a text message. Each send uses a client message id so a retry does not create a duplicate.
3. Mark messages delivered or read.
4. Start a direct conversation only with someone who shares an active tour group or organization with you.

Attachments are accepted as HTTPS URL, type, size, and checksum metadata. If you reconnect, catch-up loads messages you missed.

## 12. Voice, video, and push-to-talk

1. A group member starts a voice, video, or PTT session.
2. Members request a join token after membership is checked.
3. In PTT, one person holds the floor. Release it when you finish. A leader can force-release.
4. Leaders and tour managers can end the session.

> **Note:** Local and test environments can issue tokens without a live media server. Live LiveKit/TURN service and real-device calling are not verified yet.

## 13. Driver Mode

If you are driving during a trip:

1. Turn on Driver Mode for the current group.
2. Typed chat and video publishing are blocked.
3. Preset statuses remain available: arriving soon, stopping now, need assistance, all clear.
4. PTT remains available.
5. Turn Driver Mode off when you are no longer driving.

Leaders can see who currently has Driver Mode enabled.

## 14. Memories and albums

1. Upload a photo or other allowed media. Files are private by default.
2. Add the ready file to the group album, with an optional caption.
3. Group memories wait for leader approval.
4. If you want a memory to appear publicly, grant public-sharing consent **and** wait for approval.
5. Revoke consent at any time. Public visibility ends immediately.
6. People who can see a memory can comment, like, or unlike it.

Download links are short-lived and issued only after authorization.

## 15. Reviews

1. Complete a confirmed booking on a finished group.
2. Leave a rating from 1 to 5, with a short title if you want, and a review of at least 8 characters.
3. Published tours show visible reviews and a rating summary.

You cannot review a tour you did not actually book and complete.

## 16. Complaints

1. File a complaint about a tour, group, leader, organization, memory, comment, or review.
2. Choose a category: safety, harassment, fraud, content, privacy, or other.
3. Describe what happened. You may attach evidence media.
4. Track the complaint from your own list. Moderators move it through review, then resolve or dismiss it.

Use complaints for platform issues. For immediate danger, contact local emergency services first.

## 17. FAQ

**Is there an app I can install today?**  
No. The mobile app is still in development.

**Why is my new account pending?**  
Email or phone is not verified yet.

**Why can’t I publish a tour?**  
You need the tour-leader role or organization manager rights, plus an active plan with remaining published-tour capacity.

**Why can’t others see my live location?**  
Sharing stays off until you grant consent for that group, and only during an active tour window.

**Why is my photo not public?**  
Group memories need approval. Public listing also needs your consent.

**Can I pay with a real Iranian or international gateway today?**  
Not yet. Checkout uses sandbox adapters.

## 18. Glossary

| Term              | Meaning                                                  |
| ----------------- | -------------------------------------------------------- |
| Tour              | The trip listing travelers discover                      |
| Group / departure | One dated run of a tour                                  |
| Booking           | Your reserved or confirmed seats                         |
| Consent           | Your explicit yes, used for location and public memories |
| Checkpoint        | A place where attendance can be recorded                 |
| PTT               | Push-to-talk: hold the floor, speak, then release        |
| Driver Mode       | Safer in-trip mode that blocks typing and video          |
| Memory            | A photo or media item in a group album                   |

## Appendix. API endpoints for integrators

Base path: `/api/v1`. Authenticated calls send `Authorization: Bearer <accessToken>`. Full schemas are in Swagger at `/docs`.

| Task                       | Method and path                                                             |
| -------------------------- | --------------------------------------------------------------------------- |
| Register / login / refresh | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`             |
| Verify                     | `POST /auth/verify/request`, `POST /auth/verify/confirm`                    |
| Profile                    | `GET/PATCH /users/me`                                                       |
| Organizations              | `POST/GET /organizations`, `POST /organizations/:id/members`                |
| Plans                      | `GET /plans`                                                                |
| Subscriptions              | `POST /subscriptions`, `GET /subscriptions/:id/entitlements`                |
| Discover tours             | `GET /tours`, `GET /tours/:tourId`                                          |
| Manage tours               | `POST /tours`, `POST /tours/:tourId/publish`                                |
| Groups                     | `POST /tours/:tourId/groups`, `POST /tour-groups/:groupId/operations/start` |
| Book                       | `POST /tour-groups/:groupId/bookings`, `POST /bookings/:bookingId/checkout` |
| Location consent           | `POST /tour-groups/:groupId/location-consent/grant`                         |
| Check in                   | `POST /tour-groups/:groupId/checkpoints/:checkpointId/checkins`             |
| Chat                       | `POST /tour-groups/:groupId/chat`, `POST /chat/direct`                      |
| Calls / PTT                | `POST /tour-groups/:groupId/calls`, `POST .../ptt/acquire`                  |
| Driver Mode                | `POST /tour-groups/:groupId/driver-mode/enable`                             |
| Memories                   | `POST /media/uploads`, `POST /tour-groups/:groupId/memories`                |
| Reviews                    | `POST /bookings/:bookingId/review`                                          |
| Complaints                 | `POST /complaints`                                                          |

Realtime location uses Socket.IO namespace `/location`. Realtime chat uses `/chat`.
