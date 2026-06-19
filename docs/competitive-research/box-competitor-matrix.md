# Competitive Research: B2B Lunches And Catering Boxes

Date: 2026-06-18

Sources:
- Gulevich Catering, chef boxes: https://gulevich-catering.ru/boxes
- KOZA Box: https://koza.family/koza-box/
- ProBrunch brunch boxes: https://probrunch-saint-petersburg.ru/brunchbox
- Local snapshots saved by monolith:
  - `docs/competitive-research/snapshots/gulevich-boxes.html`
  - `docs/competitive-research/snapshots/koza-box.html`
  - `docs/competitive-research/snapshots/probrunch-brunchbox.html`

## Stakeholder Signal

The stakeholder rejected a classic restaurant/eCommerce model for the current stage.

Core logic:
- Production prepares a minimum batch of X portions.
- The client should see lunch variants for X people, not separate soup/main/salad items per person.
- Separate dishes can exist internally, but the storefront should sell a complete lunch variant.
- Order lead time: 3 days.
- Delivery focus: Saint Petersburg.
- Initial site goal: make the client call or message the manager and request a calculation.
- Cart is optional and should not be the main UX.
- Catering combines banquets and buffets into one offer: food organized in the client's space.
- SumBur can be used only as a dark kitchen/production reference, not as the customer-facing concept.

## Competitor Matrix

| Competitor | Positioning | Main CTA | Offer Model | Form / Checkout | Useful For BismiTech | Do Not Copy |
|---|---|---|---|---|---|---|
| Gulevich Catering | Event catering and chef boxes | "Рассчитать мероприятие", "Обратный звонок", phone | Event types: wedding, birthday, banquet, buffet, coffee break, chef boxes, grill, kids menu | Multi-step event questionnaire: event type, guest count, date, time, service, venue/personnel help, bar, contact | Strong B2B/event lead capture. Good model for catering requests and manager-assisted calculation. | Too broad for the first screen if the focus is regular lunches. Do not overload lunch users with event-only questions. |
| KOZA Box | Restaurant box sets for occasions | "Заказать", phone/app delivery | Fixed sets: wine, meat, seafood, vegetarian. Price per set and "from 700 rub/person". Every item has fixed pieces, e.g. 4 pcs. | Delivery/order via manager/app/phone, booking forms for restaurant flow | Clear set packaging: a client buys a ready scenario, not individual dishes. Good reference for visual cards and fixed composition. | It is B2C/event-heavy. App-store/app download flow is not needed. |
| ProBrunch | Gastro boxes and buffet categories | "Смотреть меню", phone, checkout/cart form | Categories by occasions: office/coffee break, buffet, wedding, kids, combo, desserts, drinks | Cart-style flow plus manager-calculated delivery. Fields: name, phone, delivery method, address, date, time | Good category IA and event/use-case navigation. Explicit note that delivery cost is calculated by manager. | Too many menu categories for BismiTech's current MVP; can dilute B2B lunch focus. |

## Patterns To Adopt

1. Fixed offer cards

Use cards like:
- `Обед 400`
- `Обед 500`
- `Обед 600`
- `Детская порция`
- `Кейтеринг`

Each card must show:
- price per person;
- minimum delivery quantity;
- minimum production batch;
- lead time;
- composition summary;
- KБЖУ/weight summary;
- CTA to manager.

2. Manager-first conversion

Primary CTAs:
- `Позвонить менеджеру`
- `Написать в Telegram`
- `Написать в WhatsApp`
- `Получить расчет`

Secondary CTA:
- `Оставить заявку`

Cart can stay as a technical/draft scenario, but it should not dominate the header or first viewport.

3. B2B-first fields

Main request form should ask only:
- contact name;
- company;
- phone;
- email;
- number of people;
- desired start date;
- address/district;
- comment.

Do not ask the lunch buyer to assemble first/main/salad manually.

4. Catering as one direction

Use one section: `Кейтеринг`.

Subcopy:
- food in your space;
- office, conference, production site, filming, exhibition, corporate event;
- manager calculates menu and logistics.

Do not use separate top-level "банкет" and "фуршет" modules at this stage.

5. Production logic in admin

Required admin/product fields:
- lunch variant type: 400/500/600/children/catering;
- minimum production batch;
- minimum delivery quantity;
- order lead time in days;
- active delivery region;
- default composition;
- KБЖУ per portion;
- production notes.

Required reports:
- requests by service type;
- requests by desired date;
- production portions by date and lunch variant;
- cancelled/rejected requests separately from revenue.

## Proposed IA For Iteration 2

Header:
- logo;
- phone;
- Telegram;
- WhatsApp;
- `Получить расчет`;
- secondary: technical draft/cart only if items exist.

Main nav:
- `Обед 400`
- `Обед 500`
- `Обед 600`
- `Детские порции`
- `Организация питания`
- `Кейтеринг`
- `Контакты`

First viewport:
- headline: `Готовые обеды для офиса от 4 порций`
- subheadline: `Доставка по Санкт-Петербургу. Заказ минимум за 3 дня. Оплата по счету.`
- CTA: `Позвонить менеджеру`
- CTA: `Получить расчет`
- facts: `от 4 порций`, `предзаказ 3 дня`, `КБЖУ и документы`

Lunch variants:
- three large cards: 400/500/600;
- each card: price, composition, minimums, nutrition, CTA.

Request form:
- compact, one screen, manager-facing.

Catering:
- one section with use cases and one request form.

Contacts:
- phone, Telegram, WhatsApp, VK, email.

## Implementation Backlog

Priority 1:
- Make storefront manager-first.
- Keep cart hidden/secondary.
- Add business-lunch request type.
- Store lunch request in Vendure admin.
- Email manager on new lunch request.

Priority 2:
- Add admin fields for production batch, delivery minimum and lead time.
- Add production report by requested date and lunch variant.
- Add request statuses: new, contacted, calculated, confirmed, rejected, completed.

Priority 3:
- Add separate content pages/sections for children portions and catering.
- Add downloadable weekly menu PDF only after menu process is stable.
- Add SEO pages for `бизнес-ланчи для офиса СПб`, `комплексные обеды СПб`, `корпоративное питание СПб`.

## Product Decision

The next storefront iteration should not imitate a restaurant catalog. It should behave like a B2B lead-generation product for a production kitchen:

1. The client chooses a lunch variant, not separate dishes.
2. The site captures a manager-ready request.
3. Production constraints are visible before the client contacts the manager.
4. Admin/back office stores requests and turns them into confirmed operational orders.
