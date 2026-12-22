# Hotel Kathauta View — Hotel Booking Website

Full-stack hotel reservation website — **100% free hosting**:

| Part | Kahan chalega | Cost |
|---|---|---|
| Website (HTML/CSS/JS) | **GitHub Pages** | Free |
| Database + Admin login | **Supabase** (PostgreSQL) | Free plan |
| Payment | **WhatsApp** (guest message bhejta hai, aap payment details dete ho) | Free |

## Features

**Guest website**
- Home page: rooms, amenities, about, contact, Google map, WhatsApp button
- 4 room categories: **Deluxe** (Single Room, ₹1000, 3 rooms), **Family Deluxe** (1 room, 2 double beds, ₹1800, 1 room), **Super Deluxe** (1 room + kitchen, ₹2000, 1 room), **Premium Suite** (2 rooms + kitchen, ₹2500, 2 suites)
- **Coupon `HKV10`**: guest booking page par code daale to room + mattress par **10% discount** (price database me check hota hai). Code/percent Admin → Settings me badal sakte ho.
- **Extra mattress ₹500 / night** (Settings me badal sakte ho)
- Live availability check (dates ke hisaab se kitne room bache hain)
- Online booking → **invoice turant generate** hota hai (payment ho ya na ho)
- Invoice page: Download PDF (A4), Print, "Pay via WhatsApp" button, link copy
- **UPI QR code** invoice par (amount pehle se bhara hua) — guest GPay/PhonePe/Paytm se scan karke pay kare; phone par "Pay via UPI app" button
- **Automatic email** (optional): nayi booking par hotel ko aur guest ko email

**Admin panel** (`/admin/login.html`)
- Dashboard: aaj ke check-in/out, pending bookings, mahine ka billing, balance due
- 14 din ka occupancy chart
- **Nayi booking alert**: dashboard khula ho to online booking aate hi awaaz + on-screen alert + browser notification
- Saari bookings: search, filter, status change, "Mark paid", invoice dekhna/download, guest ko WhatsApp par invoice bhejna, CSV export
- **Offline booking / invoice editor** — har cheez customise: invoice no., date, guest details, room, dates, timings, line items (kuch bhi add karo — food, laundry…), discount, GST, advance, payment mode, notes, terms. Live A4 preview.
- Rooms & Prices: price, total rooms, guests, photo, amenities badlo; nayi category add karo
- Settings: hotel details, WhatsApp no., invoice prefix & next number, GST, UPI ID, terms

Invoice numbering: `HKV/2026-27/110` se shuru (109 already ho chuka hai). Online aur offline dono ek hi series me chalte hain.

## Food menu, online food orders and separate food bills

- **Website:** the restaurant menu is on the home page (`#menu`) and guests can order at `food.html` (room service, dine-in or takeaway). Every order creates a **separate food bill** with its own numbers (`HKV/FOOD/2026-27/1, 2, 3 ...`). Prices are checked on the server.
- **Admin → Food Menu:** change prices, add / hide / delete dishes. Dishes with price 0 are never shown to guests (Poha has no clear price on the printed card: set it here and tick Active).
- **Admin → New Food Bill:** offline food bill (walk-in or room). Use **Add from food menu** to fill the menu rates. The same **Add from food menu** button also works on room bookings, so food can be added to a room invoice if you prefer one bill.
- **Dashboard:** Bill type filter (Room / Food), food orders are marked and counted separately.
- **One-time setup:** run `supabase/food-menu.sql` once in Supabase SQL Editor (safe to run again). Without it the website still shows the menu, but online ordering and food bills stay off.
- Menu card photo: `assets/menu.jpg` (shown with "View Menu Card").

---

## Folder structure

```
hotel-kathauta-view/
├── index.html            Home page
├── booking.html          Booking form
├── invoice.html          Guest invoice (secret link)
├── admin/                Admin panel (login, dashboard, editor, rooms, settings)
├── css/                  Styles
├── js/
│   ├── config.js         ← YAHAN Supabase URL + key daalni hai
│   ├── common.js, invoice.js, ...
│   └── admin/
├── assets/               Images (apni hotel photos yahan daalo)
└── supabase/schema.sql   Database setup (ek baar run karna hai)
```

---

## STEP-BY-STEP SETUP

### Step 1 — Zaroori software install karo
1. **VS Code**: https://code.visualstudio.com
2. **Git**: https://git-scm.com/downloads (install me sab default rakho)
3. **GitHub account**: https://github.com (free)
4. VS Code me extension install karo: **Live Server** (Ritwick Dey) — local testing ke liye

Git install ke baad VS Code ka terminal kholo (`Ctrl + ~`) aur ek baar apna naam/email set karo:
```bash
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

### Step 2 — Project VS Code me kholo
1. Zip ko extract karo (jaise `Documents/hotel-kathauta-view`)
2. VS Code → **File → Open Folder** → `hotel-kathauta-view` folder select karo

### Step 3 — Free database banao (Supabase)
1. https://supabase.com → **Start your project** → "Continue with GitHub" se login
2. **New project**:
   - Name: `hotel-kathauta-view`
   - Database Password: strong password (kahin save kar lo)
   - Region: **South Asia (Mumbai)**
   - **Create new project** → 1–2 minute wait
3. Left menu → **SQL Editor** → **New query**
4. VS Code me `supabase/schema.sql` kholo → sab copy (`Ctrl+A`, `Ctrl+C`) → Supabase me paste → **Run**
   "Success. No rows returned" aana chahiye.
5. **Admin user banao**: Left menu → **Authentication → Users → Add user → Create new user**
   - Email + Password daalo (yahi admin login hoga)
   - **Auto Confirm User** ✔ tick karo → Create
6. Wapas **SQL Editor** me ye run karo (email apna daalo):
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'hotelkathautav@gmail.com';
   ```
7. **Public signup band karo** (security): Authentication → **Sign In / Providers** (ya Settings) → "**Allow new users to sign up**" ko OFF → Save.
8. **Keys copy karo**: Project Settings (⚙️) → **API Keys** (ya "Data API")
   - **Project URL** (jaise `https://abcd1234.supabase.co`)
   - **anon public** key (Legacy API keys tab) *ya* **publishable** key (`sb_publishable_...`)
9. VS Code me `js/config.js` kholo aur dono values paste karo:
   ```js
   window.APP_CONFIG = {
     SUPABASE_URL: 'https://abcd1234.supabase.co',
     SUPABASE_ANON_KEY: 'eyJhbGciOi....',
   };
   ```
   ⚠️ **service_role / secret key kabhi mat daalna** — wo public ho jayegi. Anon/publishable key public hone ke liye hi bani hai; database Row Level Security se protected hai.

### Step 4 — Local test karo
1. VS Code me `index.html` par **right-click → Open with Live Server**
2. Browser me website khulegi. Rooms dikhne chahiye.
3. Ek test booking karo → invoice page khulega
4. `http://127.0.0.1:5500/admin/login.html` → Step 3 wala email/password → dashboard me booking dikhegi
5. Test booking ko dashboard se **Cancelled** kar do (ya Edit → Delete)

### Step 5 — GitHub par code daalo
**Aasaan tarika (VS Code button):**
1. VS Code left side **Source Control** icon (branch jaisa) → **Publish to GitHub**
2. GitHub login allow karo → **Publish to GitHub public repository** chuno → naam `hotel-kathauta-view`
3. Saari files select → OK. Code GitHub par chala jayega.

**Terminal se (alternative):**
1. https://github.com/new → Repository name `hotel-kathauta-view` → **Public** → Create (README add mat karo)
2. VS Code terminal me:
   ```bash
   git init
   git add .
   git commit -m "Hotel Kathauta View website"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/hotel-kathauta-view.git
   git push -u origin main
   ```

> Free GitHub account par GitHub Pages ke liye repo **Public** hona chahiye. Code public hoga, lekin booking data Supabase me safe rehta hai (sirf admin dekh sakta hai).

### Step 6 — Website live karo (GitHub Pages)
1. GitHub par repo kholo → **Settings → Pages**
2. **Source**: Deploy from a branch → Branch: **main** / **/(root)** → **Save**
3. 1–3 minute wait → upar link aayega:
   `https://YOUR-USERNAME.github.io/hotel-kathauta-view/`
4. Admin panel: `https://YOUR-USERNAME.github.io/hotel-kathauta-view/admin/login.html` (bookmark kar lo)
5. Supabase → Authentication → **URL Configuration** → Site URL me apna GitHub Pages link daal do.

### Step 7 — Pehli setting (admin panel me)
1. **Rooms & Prices**: price, rooms aur guests pehle se bhare hain (Deluxe ₹1000 ×3, Family Deluxe ₹1800 ×1, Super Deluxe ₹2000 ×1, Premium Suite ₹2500 ×2) — ek baar check kar lo.
2. **Settings**: WhatsApp number, UPI ID, GSTIN (agar hai), terms check karo. Extra mattress ₹500 aur coupon HKV10 (10%) pehle se set hain.
3. **UPI ID** Settings me zaroor daalo (jaise `9919903898@ybl`) — tabhi invoice par QR code aayega.
4. **Photos**: hotel, rooms aur gallery ki photos `assets/` folder me pehle se lagi hain (room photos `assets/rooms/`, gallery `assets/gallery/`). Nayi photo badalne ke liye file `assets/rooms/` me daalo → Admin → Rooms & Prices me **Cover photo** aur **More photos** (comma se alag) me path likho → code GitHub par push karo. Website par photo par click karne se badi dikhti hai.

---

## Pehle se Supabase bana liya tha? (purana schema.sql run ho chuka hai)
Naya `schema.sql` dobara run **mat** karo. Iski jagah `supabase/update-existing-db.sql` kholo → SQL Editor me paste → Run. Isse naye rooms, ₹500 mattress aur coupon aa jayenge; purani bookings/invoice waise hi rahengi.
Naya project hai to sirf `schema.sql` run karo.

## Coupon HKV10
- Booking page par "Coupon code" box me `HKV10` likho → Apply → 10% off. Link se bhi chalega: `booking.html?coupon=HKV10`.
- Discount invoice par "Discount (Coupon HKV10)" ke naam se dikhta hai. GST on ho to GST discount ke baad ke amount par lagta hai.
- Band karna ho: Admin → Settings → "Coupon is active" untick.
- Offline booking me coupon automatic nahi hota; editor me Discount box me amount daalo.

## UPI QR payment (free, koi gateway nahi)
1. Admin → **Settings → UPI ID** me apni UPI ID daalo → Save.
2. Ab har invoice (website, PDF, print) par **"Scan & Pay (UPI)"** QR aayega jisme baaki amount aur invoice number pehle se bhara hota hai.
3. Guest mobile par invoice khole to **"Pay via UPI app"** button se seedha GPay/PhonePe/Paytm khulta hai.
4. Paisa seedha aapke bank account me aata hai (koi fee nahi). Guest screenshot WhatsApp karega → aap admin me **Mark paid** karo.
   (Payment automatic verify nahi hota — apne UPI app me check karke hi Mark paid karna.)

## Nayi booking alert (admin dashboard)
1. Dashboard kholo → upar **🔔 Enable booking alerts** dabao → browser "Allow" karo.
2. Jab tak dashboard tab khula hai, online booking aate hi **awaaz + popup + notification** aayega aur list apne aap update hogi.
3. Purane project me ye feature chahiye to `supabase/schema.sql` ka section 9 (REALTIME) SQL Editor me run kar do. (Naya setup me ye already hai.) Realtime na chale to bhi dashboard har 60 second me khud refresh hota hai.

## Automatic emails (optional, free — EmailJS)
Nayi online booking par **aapko** (Settings wala email) aur **guest ko** (agar usne email diya) email jaata hai.
1. https://www.emailjs.com → free account (200 emails/month).
2. **Email Services → Add New Service → Gmail** → `hotelkathautav@gmail.com` connect karo → **Service ID** copy (jaise `service_abc123`).
3. **Email Templates → Create New Template**:
   - **To Email**: `{{to_email}}`
   - **Subject**: `{{subject}}`
   - **Content**: `{{message}}`
   - **Reply To**: `{{reply_to}}`
   - Save → **Template ID** copy (jaise `template_xyz789`).
4. **Account → General → Public Key** copy.
5. `js/config.js` me teeno daalo:
   ```js
   EMAILJS_PUBLIC_KEY: 'your_public_key',
   EMAILJS_SERVICE_ID: 'service_abc123',
   EMAILJS_TEMPLATE_ID: 'template_xyz789',
   ```
6. EmailJS → Account → **Security** → "Allowed origins" me apna GitHub Pages link daal do (spam se bachav).
7. Push karo → website se test booking karke email check karo.
Khaali chhodoge to email band rahega, baaki sab normal chalega.

---

## Roz ka kaam

| Kaam | Kaise |
|---|---|
| Online booking aayi | Alert aayega, dashboard me "Pending" dikhegi. Guest UPI QR se pay karke WhatsApp karega → UPI app me check karo → **Mark paid** (status Confirmed ho jayega) |
| Offline/walk-in booking | **New Offline Booking** → details bharo → "Auto-fill room charges" → Save & Download PDF |
| Guest ko invoice bhejna | Booking ke saamne **WhatsApp** button (invoice link ke saath message) |
| Advance mila | Edit → Advance received bharo → Save (status khud Partial/Paid ho jayega) |
| Cancel | Status dropdown → Cancelled (room wapas available) |
| Purana invoice dobara | Dashboard → Invoice → Download PDF |
| Repeat guest | Edit → **Duplicate** |
| Naya financial year | Settings → prefix `HKV/2027-28/` aur next number `1` |

## Code update karna
File edit karo → VS Code Source Control → message likho → **Commit** → **Sync / Push**. 1–2 minute me website update.

---

## Zaroori notes
- **Supabase free project** 7 din tak koi activity na ho to pause ho sakta hai. Bookings aati rahengi to chalta rahega; pause ho jaye to Supabase dashboard me "Restore" dabao. Har mahine **Export CSV** se backup le lo.
- GST: default **OFF** (aapke pehle invoice jaisa). Settings me ON kar sakte ho — invoice par CGST + SGST alag dikhega aur title "TAX INVOICE" ho jayega.
- Price server (database) par calculate hota hai, guest browser se price change nahi kar sakta.
- Same mobile number se 1 ghante me max 5 online booking (spam protection).
- Custom domain `hotelkathautaview.com` Cloudflare Pages ke Custom domains me juda hai.

## Problem aaye to
| Problem | Solution |
|---|---|
| "Database not connected" | `js/config.js` me URL/key sahi daalo, push karo |
| Rooms nahi dikh rahe | `schema.sql` poora run hua? SQL Editor me `select * from room_categories;` |
| Admin login: "not an admin" | Step 3.6 wala SQL run karo (sahi email ke saath) |
| Login error "Invalid login credentials" | User banate waqt Auto Confirm tick tha? Password check karo |
| GitHub Pages 404 | Settings → Pages me branch main / root select hai? 2–3 min wait |
| Website par purana version | Browser me `Ctrl + Shift + R` |


---

## Room photos: device se upload + edit (Admin -> Rooms & Prices)

1. **Ek baar** Supabase -> SQL Editor me `supabase/storage-setup.sql` run karo (public bucket `room-images` banta hai; sirf admin upload/delete kar sakta hai).
2. Admin -> Rooms & Prices -> **+ Add photos** (phone/computer se). Har photo: **Edit** (crop, rotate, flip, zoom, brightness, contrast, colour), **Replace**, **Delete**, left/right move, **star = cover photo**.
3. Room card par **Save** dabao — tabhi photos upload hoti hain / delete hoti hain.

## Galat characters (a-hat, Euro...) dikhe to

Ye tab hota hai jab SQL file PowerShell se bina `-Encoding UTF8` ke copy hui ho. SQL Editor me `supabase/fix-encoding.sql` ek baar run karo. SQL copy karte waqt ye use karo:
`Get-Content .\supabase\schema.sql -Raw -Encoding UTF8 | Set-Clipboard`


---

## Check-in / Check-out / Cancel / Delete + time record (Admin -> Dashboard)

1. **Ek baar** Supabase -> SQL Editor me `supabase/booking-tracking.sql` run karo (safe, dobara run kar sakte ho). Isse har booking par time save hone lagta hai aur activity log banta hai.
2. Dashboard me har booking ke saath buttons: **Confirm -> Check-in -> Check-out** (status ke hisaab se ek hi button dikhta hai), **Cancel** (reason pooch kar), **Reopen**, **Undo check-out**, **Delete** (type `DELETE` likhna padta hai).
3. Status ke neeche time dikhta hai (In / Out / Cancelled / Paid, IST me). Time database khud lagata hai, browser se badla nahi ja sakta.
4. **Activity log** (upar button): kisne kab kya kiya, search + date filter + **Export CSV**. Booking delete hone ke baad bhi log me record rehta hai.
5. **Export CSV** (bookings) me ab confirmed/checked-in/checked-out/cancelled/paid time aur cancel reason bhi aate hain - report ke liye.

## Website map: Share location + app buttons

- Map ke neeche: **Share location** (phone me share menu), **WhatsApp**, **Copy address**, **Get directions**.
- Mobile par **Open in your app**: Google Maps, Apple Maps (iPhone), Uber, Ola. Android par Rapido, inDrive, Bharat Taxi, Porter ko hotel location `geo:` link se bheji jaati hai (official nahi, phone par test karo), aur **Other apps** se phone ka app chooser khulta hai.


## Automatic email (EmailJS) - sahi setting

`js/config.js` me teen value bharo (config.js ko kisi zip se overwrite mat karna, warna email band ho jayega):
`EMAILJS_PUBLIC_KEY` (EmailJS -> Account -> General), `EMAILJS_SERVICE_ID` (Email Services), `EMAILJS_TEMPLATE_ID` (Email Templates).
Template: To Email `{{to_email}}`, Reply To `{{reply_to}}`, Cc = hotel ka email, Subject `{{subject}}`, Content me `{{message}}`.
Ab ek booking par sirf **1 email** jaati hai: guest ko (aur Cc me hotel ko). Guest ne email nahi diya to sirf hotel ko.

## Resend mail + 24-hour cancellation

- Dashboard me jis booking me guest ka email hai, wahan **✉ Resend mail** button (invoice popup me bhi). Status ke hisaab se "received / confirmed / cancelled" mail jaati hai, aapko Cc me copy milti hai. 1 mail = 1 EmailJS request.
- Cancellation sirf booking ke **24 ghante ke andar**, WhatsApp ya call se. Ye text booking page, invoice page, invoice terms aur email me aata hai. Invoice page par 24 ghante ke andar "Cancel on WhatsApp / Call" button, uske baad "ab cancel nahi ho sakti" dikhta hai.
- Purani invoice terms update karne ke liye `supabase/cancellation-policy.sql` ek baar run karo (ya Admin -> Settings -> Terms me line badlo).


## SEO: sitemap.xml + robots.txt

- `sitemap.xml` (sirf public pages: home + booking) aur `robots.txt` project ke root me hain. Admin (`/admin/`) aur invoice search me nahi aate.
- Live hone ke baad Google Search Console me `sitemap.xml` submit karo.
- Site ka main domain ab `https://hotelkathautaview.com` hai (canonical, sitemap, robots.txt, og tags sab isi par set hain).
- Home page par rooms ke 4 cards plain HTML me hain (search engines ke liye). Website khulne par Supabase ke live rooms/prices unki jagah le lete hain.
- `404.html`: galat URL par asli 404 page dikhata hai.
- `google56dbe795bf72e762.html`: Google Search Console verification file. Isko delete mat karna, warna verification hat jayegi. `index.html` ke head me bhi ek verification meta tag hai.

## Guest reviews (verified guests only)
1. Supabase → SQL Editor → run `supabase/reviews.sql` once.
2. Guests write a review from the **Reviews** section on the home page. They must enter the invoice number and the mobile number used for the booking, so only real guests can post. One review per booking; the name is shown as "First L.".
3. New reviews are hidden until you approve them: Admin → **Guest Reviews** → Approve / Hide / Reply / Delete.

## Map location
The map and all direction buttons use the Google Maps place https://maps.app.goo.gl/tr2cNC5DU7bEVAUG7 (see `js/site.js`). If Admin → Settings → "Google Maps embed URL" is filled, it overrides the map — keep it empty to use this place.


## Website pages (SEO sub-pages)

`/` (landing page), `/rooms`, `/food`, `/gallery`, `/location`, `/about`, `/faq`, `/contact`, `/booking`. Sub-pages share the header/footer and `css/style.css`; `js/page.js` loads hotel settings on them. All are listed in `sitemap.xml`. `_headers` sets caching and basic security headers on Cloudflare Pages.

## Social links

Run `supabase/social-links.sql` once in Supabase → SQL Editor. Then Admin → Settings → **Social links** tab: paste your Facebook / Instagram / YouTube / X / Telegram / LinkedIn / Google links and press Save. Icons appear in the website footer and on the Contact page; empty boxes are hidden.


## Booking Status (Admin -> Booking Status)
1. **Ek baar** Supabase -> SQL Editor me `supabase/room-status.sql` run karo.
2. Tab kholo -> **Room setup** me har room number ka type chuno (2 room wale suite ke liye "Sold with") -> Save.
3. Date + nights chuno, room block tap karo = **Full**, dobara tap = **Free**. Website par availability isi se update hoti hai.
4. Website wali booking ko **Give room** se number do (double count nahi hoga).

Map buttons: Waze hata diya; inDrive aur Bharat Taxi add kiye. Phone par links app me khulte hain.
