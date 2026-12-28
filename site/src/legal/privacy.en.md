## §1. Who is responsible for your data

1. The controller of personal data is DDK Services Sp. z o.o., with its registered office in Wieprz, ul. Browarna 950, 34-382 Wieprz, Poland, entered in the register of entrepreneurs of the National Court Register (KRS) under number 0001084516 (District Court in Bielsko-Biała, 8th Commercial Division of the KRS), tax ID (NIP) PL5532588947, REGON 527577467, share capital PLN 5,000 (“we”), the owner of the Mileva service.
2. This policy covers the Mileva application and the website [mileva-app.com](https://mileva-app.com/en/).
3. For personal data matters, write to [contact@mileva-app.com](mailto:contact@mileva-app.com) or to our postal address. We have not appointed a data protection officer.
4. Mileva is an independent service, not affiliated with Tesla, Inc. Tesla processes your car's data under its own rules. It may use information it receives from us or from you in connection with linking your car in accordance with its [privacy notice](https://www.tesla.com/legal/privacy).
5. Mileva is intended for adults.

## §2. What data we collect and why

We collect the data needed for Mileva to work. We do not sell it or use it for advertising. We receive car data from Tesla, with the permission you give on Tesla's website, and the rest from you and your browser.

The legal bases are in Article 6(1) GDPR: (a) consent, (b) contract, (c) legal obligation and (f) our legitimate interest, described in the “Purpose” column.

| Data | Purpose | Basis | How long |
| --- | --- | --- | --- |
| **Account:** e-mail, name, password hash, encrypted two-step sign-in secret, backup code hashes, dates of account creation and last sign-in, language, end of the trial period | Running the account, signing in, reminders about the end of the trial period, protection against break-ins | b, f | Until the account is deleted |
| **Sessions:** identifiers of signed-out sessions | Invalidating a session after sign-out | f | 30 days at most |
| **Tesla connection:** encrypted access keys to the Tesla Account (no password) | Obtaining your cars' data | b | Until the Tesla Account is disconnected or the account is deleted |
| **Cars:** VIN, name, model, version and colour, software, warranty, service history and specification | Showing your cars and their details | b | Until the car's data or the account is deleted |
| **Car state:** battery, range, charging, mileage, drives, temperatures, locks, windows, tyres, Sentry mode, climate control, connectivity | Dashboard, history, statistics | b | Until the car's data or the account is deleted |
| **Location:** GPS positions, routes, parking and charging places, saved places (e.g. Home) | Maps, charging costs by place, position on the dashboard | a | Until the location history (also when withdrawing consent) or the account is deleted |
| **Supercharger history** (only if you turn it on): dates, energy, fees, details needed to download invoices and, with location consent, the name of the place, including from before the car was added. We do not store the invoices themselves; we fetch them from Tesla at your request | Actual charging costs and invoices | b, a (place) | Until the car's data or the account is deleted; the place also until the location history is deleted |
| **Settings:** energy prices, comparison with a combustion car | Calculating costs, running the app | b | Until the account is deleted |
| **API keys:** name, key prefix and hash, permissions, date of last use | Your integrations' access to your data | b | Until the account is deleted |
| **E-mail notifications** (only if you turn them on): selected types, language and a log of sent messages with the car's name and the text, e.g. about an unlocked car, battery level or finished charging, without location | Sending the notifications you chose to the account address | b | Until the account is deleted; the log also until the car's data is deleted |
| **Browser notifications** (currently turned off, we send nothing this way): subscription address and browser type, settings and log from when they worked | Being able to restore notifications on devices where they were turned on | f | Until the account is deleted; the log also until the car's data is deleted. We will delete them earlier at your request |
| **Statistics of requests to Tesla:** time, type and result of the request, daily number of signals from the car | Controlling the costs we pay Tesla, detecting failures | f | 400 days; after account deletion with no link to you or the VIN |
| **Payments** (once sales start): invoice details, orders and payment history and, for bank transfers, the sender's name, account number and transfer reference. We do not collect card details | Settlements and tax obligations | b, c | Paid orders: 5 years from the end of the year in which the tax was due. Unpaid orders: up to 90 days |
| **Correspondence:** e-mail address and content of messages to us, including those from the “Request access” form (it also asks whether the account is for you or for a company; name and message are optional) | Replies, creating accounts, complaints, defence against claims | b, f | Up to 3 years after the matter is closed |
| **Technical logs:** IP address, time, requested address without parameters, errors | Security and fixing failures | f | Application logs are erased when the application is updated; others until removed during server work, no longer than needed for this purpose |
| **Database backups** | Restoring data after a failure | f | 14 days |
| **Statistics of the mileva-app.com website** (only with your consent): random identifier from a cookie, pages visited, clicks and the fact that a form was sent (without its content), traffic source, type of device and browser, approximate location (country, city) | Checking which content is useful and how visitors find us | a | 14 months at most |

Providing an e-mail address and connecting a Tesla Account is voluntary, but Mileva cannot work without them. We do not collect recordings from the car's cameras. We do not make decisions about you based solely on automated processing that would have legal or similarly significant effects.

## §3. Car location and read-only access

1. We store the car's precise location only with your explicit consent, which Mileva asks for after your first sign-in. Without consent we show battery, charging, mileage and energy use, but no maps or places.
2. You can withdraw consent at any time in Settings → Privacy and data. You can delete the entire location history at the same time. Withdrawal does not affect the lawfulness of earlier processing.
3. If other people use your car, Mileva also records their routes. Tell them before you connect the car.
4. Mileva asks Tesla for read access to the car's data and location. If you turn on Supercharger history yourself, it also asks for the charging management permission, because Tesla does not provide this history with a narrower one. Mileva uses it only to read the history and invoices. It does not send commands to the car, such as unlocking the doors or starting charging. The only thing sent to the car is a signed data-sending configuration, which you turn on yourself after adding the Mileva key.
5. Accounts connected to Tesla before 19 December 2026 may also have granted Mileva command permissions. Mileva does not use them. You can revoke them in your Tesla Account and connect it to Mileva again.
6. You can revoke Mileva's access to your cars in Settings, in your Tesla Account or by removing the Mileva key from the car. When you disconnect in Settings, you decide whether to delete the collected history.

## §4. Where your data is and who receives it

The application, database and backups run on a server in Milan, Italy. We serve maps from the same server, so the map area you view is not sent to an external provider.

| Recipient | What they receive | Role and country |
| --- | --- | --- |
| **OVHcloud** (hosting) | Data stored on the server | Processor; server in Italy |
| **Tesla, Inc.** and its companies | The fact that you connect your car to Mileva and our requests for car data | Separate controller; EU and USA |
| **Tesla** (car image server) | Your browser's IP address and car version codes, without the VIN | Separate controller; EU and USA |
| **Zoho** (e-mail and sending messages from the application) | E-mail address and content of correspondence with us, requests from the website form and messages sent by Mileva, e.g. with a link to set a new password, a notification about the car or a reminder about the end of the trial period | Processor; data centre in the EU, remote access by technical support in India possible |
| **The bank that holds our account** (when you pay by bank transfer) | Transfer details: sender, account number, amount and reference | Separate controller; Poland |
| **Payment operator** (once we offer BLIK or card payments) | Payment details | We will name it in this policy before we offer these payments |
| **Google Ireland Limited** (Google Analytics on mileva-app.com, only with your consent) | The website visit statistics described in §2 and your browser's IP address, without account or car data | Processor; EU and USA |
| **Anthropic Ireland, Limited** (Claude, an AI tool for developing and maintaining Mileva; the application itself sends nothing to it) | Data from the database that may be visible during work on the server, e.g. when fixing a failure | Processor; stored in the USA, also processed in other countries, including outside the EU |

1. Until 21 December 2026 the application ran on an OVHcloud server in Singapore. A copy of the data from that day remains there solely in case of a failure after the move. We will delete it by 4 January 2027 at the latest.
2. We may disclose data to public authorities where the law requires it, and to our legal and accounting advisers to the extent necessary.
3. When data goes outside the European Economic Area, the basis is a European Commission adequacy decision (e.g. for US companies in the Data Privacy Framework) or standard contractual clauses. Write to us if you would like information about these safeguards.
4. Our server downloads exchange rates and fuel prices without any data about you.

## §5. Cookies and the mileva-app.com website

The mileva-app.com website uses Google Analytics only with your consent. Until you agree, the Google script does not load and we send nothing to Google. You can withdraw consent at any time with the “Cookie settings” button in the footer, and we will then also delete the Google Analytics cookies. Google's advertising features are turned off. We will ask for your choice again after 180 days.

The application uses only cookies that are necessary for it to work and does not contain Google Analytics, so it does not ask for cookie consent.

| Name or place | What it is for | How long |
| --- | --- | --- |
| **Session cookie** | Keeps you signed in | 30 days or until you sign out |
| **Two-step sign-in cookie** | Remembers the sign-in state between password and code | 5 minutes |
| **Trusted device cookie** | Skips the code on a device you mark as trusted | 30 days |
| **Tesla connection cookie** | Protects linking the Tesla Account against forgery | 10 minutes |
| **Browser storage** | Remembers language, selected car, tutorial progress and time of last activity (for automatic sign-out) | Until you clear browser data |
| **`_ga` and `_ga_…`** (website, only with consent) | Google Analytics: tell visitors and visits apart | 180 days from the last visit or until consent is withdrawn |
| **Browser storage on the website** | Remembers your choice about Google Analytics | Until you change your choice or clear browser data; we ask again after 180 days |

## §6. Your rights

1. You have the right to access your data and receive a copy, to rectification, erasure, restriction of processing, data portability and to withdraw consent at any time.
2. **You also have the right to object** to processing based on our legitimate interest.
3. In Settings → Privacy and data you can download your data in one file, withdraw location consent and delete your account yourself. For other matters write to contact@mileva-app.com. We will reply within one month.
4. You can lodge a complaint with the President of the Polish Personal Data Protection Office ([uodo.gov.pl](https://uodo.gov.pl)) or with the supervisory authority in the country where you live.
5. Account deletion takes effect immediately: we erase the account, cars, their entire history, places, settings and API keys. Only the data of paid orders required by tax law remains. In the statistics of requests to Tesla, a random identifier replaces the VIN. Data disappears from backups within 14 days at the latest.

## §7. Security and changes to this policy

1. We protect data with measures including an encrypted connection, storing passwords and API keys only as hashes, encrypting Tesla Account access keys, two-step sign-in, lockout after repeated failed attempts, automatic sign-out and separation of users' data.
2. If a personal data breach is likely to result in a high risk to your rights, we will inform you without undue delay.
3. We may change this policy, for example when we add a feature or a provider. We will announce material changes by e-mail at least 14 days in advance. Any new use of data that requires consent will start only after you give it.
4. This version applies from 28 December 2026.
