# Product Audit: BismiTech Catering

Дата проверки: 04.06.2026  
Контур проверки: локальный Docker Compose `docker-compose.catering.yml`, PostgreSQL, Vendure API/Admin/Dashboard, React storefront, mailbox, manager wiki.

## 1. Краткий вывод

Продукт работает как локальный MVP: витрина получает товары через GraphQL, checkout создает заказ в Vendure, кастомные поля заказа пишутся в PostgreSQL, заявки на дегустацию/банкет сохраняются отдельно, email-уведомления в dev-режиме попадают в mailbox.

Для production старый `docker-compose.catering.yml` использовать нельзя: он dev-oriented, публикует наружу `3000`, `5174`, `5432`, запускает Vite dev server и Vendure через dev-команды. Для VPS добавлен отдельный production-контур:

- `Dockerfile.production`
- `docker-compose.production.yml`
- `Caddyfile.production`
- `.env.production.example`
- `deploy/ubuntu/install.sh`

Production-контур должен публиковать наружу только `80/443`; админка, dashboard, mailbox и wiki доступны только через localhost/SSH tunnel.

## 2. Архитектура и взаимодействие

| Компонент | Факт |
|---|---|
| Витрина | React + Vite |
| Backend | Vendure 3.6.4 |
| API | GraphQL |
| Shop API | `/shop-api`, публичен для витрины |
| Admin API | `/admin-api`, должен быть закрыт от внешнего интернета |
| Admin UI | `/admin/`, должен быть закрыт от внешнего интернета |
| Dashboard | `/dashboard/`, должен быть закрыт от внешнего интернета |
| Email | Vendure EmailPlugin; dev mailbox или SMTP |
| БД | PostgreSQL 16 |
| Хранение customFields | Отдельные типизированные колонки PostgreSQL, не JSONB |
| Заявки дегустации/банкета | Отдельная таблица `catering_request` |

GraphQL используется корректно: витрина обращается к `/shop-api`, получает товары, КБЖУ, создает заказы и отдельные заявки.

## 3. Проверка БД

PostgreSQL работает:

```text
current_database: vendure-dev
current_user: vendure
version: PostgreSQL 16.14
```

Ключевые таблицы существуют:

- `order`
- `customer`
- `product_variant`
- `global_settings`
- `catering_request`

Кастомные поля заказа хранятся отдельными колонками:

- `customFieldsDeliverydate`
- `customFieldsDeliveryinterval`
- `customFieldsDeliveryregion`
- `customFieldsCompany`
- `customFieldsCustomercomment`
- `customFieldsServicetype`
- `customFieldsOrdersource`
- `customFieldsResponsiblemanager`
- `customFieldsOperationalstatus`

B2B-реквизиты клиента:

- `customFieldsLegalname`
- `customFieldsInn`
- `customFieldsKpp`
- `customFieldsDocumentemail`

КБЖУ товара:

- `customFieldsPortionweight`
- `customFieldsCaloriesper100g`
- `customFieldsProteinper100g`
- `customFieldsFatper100g`
- `customFieldsCarbsper100g`
- `customFieldsCaloriesperportion`
- `customFieldsProteinperportion`
- `customFieldsFatperportion`
- `customFieldsCarbsperportion`

Вывод: формат данных нормальный для отчетов. JSONB для этих полей не используется и сейчас не нужен.

## 4. Функциональная проверка

Проверен сценарий через браузер:

1. Открыта витрина.
2. Добавлено 12 порций блюда.
3. Открыта корзина.
4. Заполнены контакт, компания, реквизиты, телефон, email, адрес, комментарий.
5. Телефон `89990000000` нормализован в `+79990000000`.
6. Заказ отправлен.
7. UI показал сообщение: `Ваш заказ принят. Номер заказа №01243`.
8. В БД появился заказ:

```text
code: UZXCJVY1AUVWMK7U
state: PaymentAuthorized
total_with_tax: 278160
company: QA Company
deliveryDate: 2026-06-05 09:00:00
deliveryInterval: 11:00-15:00
deliveryRegion: moscow
serviceType: business-lunch
orderSource: website
operationalStatus: new
```

Ошибка `ORDER_MODIFICATION_ERROR` в этом сценарии не воспроизвелась.

## 5. Витрина

Проверено:

- русский текст рендерится корректно;
- товары загружаются через GraphQL;
- КБЖУ отображается;
- телефон нормализуется;
- email не принимает пробелы;
- корзина блокирует отправку ниже минимальной суммы;
- заказ сохраняется в Vendure;
- отдельные заявки дегустации/банкета идут через отдельную GraphQL-мутацию.

Замечания:

- на локальном dev-контуре используется Vite dev server, не production serving;
- картинки блюд сейчас завязаны на внешние Unsplash URL, для production лучше заменить на собственные assets;
- текущий короткий номер заказа для клиента вычисляется из системного кода, а не хранится отдельной уникальной бизнес-нумерацией.

## 6. Админ-панель и Dashboard

Проверено:

- вход в админку работает;
- список заказов показывает заказы;
- последние заказы показывают дату/время;
- customFields заказа пишутся в БД;
- операционный раздел `/dashboard/catering-operations` показывает заявки и производственный отчет.

Замечания:

- текущий dev-порт `3000` отдает `/admin/`, `/dashboard/`, `/mailbox` без сетевого ограничения. Это неприемлемо в production;
- production reverse proxy закрывает эти маршруты от публичного домена и публикует их только на `127.0.0.1:8081`;
- раздел `catering-operations` пока выглядит утилитарно. Для менеджеров нужен дальнейший UX: фильтры, карточки заявок, отметка обработки, назначение менеджера.

## 7. Email

Проверено:

- dev mailbox доступен на `/mailbox`;
- уведомления о новых заказах и заявках создаются;
- email для уведомлений хранится в `global_settings.customFieldsNotificationemail`.

Production-изменение:

- при `NODE_ENV=production` сервер требует `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`;
- если SMTP не настроен, сервер должен падать при старте, а не молча писать письма в dev mailbox.

Рекомендация:

- использовать рабочий ящик `orders@domain.ru`;
- личные почты менеджеров подключать через пересылку/группу;
- не использовать dev mailbox в production.

## 8. Wiki

Проверено:

- wiki открывается как статический HTML;
- скриншоты загружаются;
- анимированный курсор и подсказки рендерятся;
- есть поиск по разделам;
- есть печать/PDF.

Production-решение:

- wiki не публикуется во внешний интернет;
- доступ через SSH tunnel на `127.0.0.1:8082`.

## 9. Security-проверка

Проверки dev-контура:

| Проверка | Результат |
|---|---|
| `/admin-api` без логина | Заказы не отдает, возвращает FORBIDDEN |
| `/shop-api` introspection | Включена |
| `/admin/`, `/dashboard/`, `/mailbox` | Доступны на публично опубликованном dev-порту |
| Security headers | В dev-контуре почти отсутствуют |
| `X-Powered-By` | Светится Express |
| Вредный ввод в заявку | `<script>` и `drop table` блокируются |
| PostgreSQL port | В dev compose опубликован наружу |

Исправления для production:

- `apiOptions.introspection = false` при `NODE_ENV=production`;
- GraphQL playground/debug выключены при `NODE_ENV=production`;
- `cookieOptions.secret` берется из `COOKIE_SECRET`;
- superadmin credentials берутся из env;
- Caddy добавляет базовые security headers;
- public reverse proxy отвечает `404` на `/admin*`, `/admin-api*`, `/dashboard*`, `/mailbox*`;
- Postgres не имеет public port в production compose;
- Vendure не имеет public port в production compose.

Оставшиеся security-задачи перед реальным запуском:

- настроить firewall на VPS: открыть только `22`, `80`, `443`;
- ограничить SSH по ключам;
- включить регулярные backup;
- заменить dev/test данные;
- проверить SMTP SPF/DKIM/DMARC;
- провести внешний pentest после деплоя на staging.

## 10. Нагрузочная проверка

Локальный smoke-test:

| Сценарий | Запросов | Concurrency | OK | p50 | p95 | p99 |
|---|---:|---:|---:|---:|---:|---:|
| `GET /` storefront | 120 | 12 | 120 | 34 ms | 106 ms | 121 ms |
| `/shop-api` products query | 180 | 18 | 180 | 1842 ms | 3754 ms | 3815 ms |

Вывод:

- статическая витрина быстрая;
- GraphQL products query на dev-контуре медленный под параллельной нагрузкой;
- для production нужны кэширование витрины/static assets, индексы/оптимизация queries и мониторинг latency.

Важно: это smoke-test, не полноценный нагрузочный тест. Для production capacity нужно гонять staging на VPS с production compose.

## 11. Build-проверки

Пройдено:

- storefront TypeScript: OK;
- storefront production build: OK;
- backend TypeScript по `tsconfig.catering.json`: OK;
- production Dockerfile target `web`: OK;
- production Dockerfile target `server`: OK;
- production compose config: OK.

Не пройдено/не применимо:

- общий `tsc -p packages/dev-server/tsconfig.json --noEmit` падает на Vendure test/example/dashboard source. Для production добавлен отдельный `tsconfig.catering.json`, исключающий тестовые и примерные плагины.

## 12. Бизнес-логика: строгая оценка

Работает:

- B2B checkout с реквизитами;
- дата/интервал/регион доставки;
- тип услуги;
- отдельные заявки дегустации/банкета;
- производственный отчет по дате и блюдам;
- отмены исключаются из выручки в операционной аналитике;
- email-уведомления имеют точку настройки.

Недостаточно для зрелого production:

- нет полноценного workflow управления операционными статусами в удобном менеджерском UI;
- нет отдельной бизнес-нумерации заказов;
- нет SLA/логирования коммуникаций с клиентом;
- нет ролей `manager/admin/superadmin`, заточенных именно под кейтеринг, в документации роли описаны, но продуктово их еще нужно закрепить правами;
- нет production backup/restore автоматизации;
- нет платежного/счетного workflow с бухгалтерией;
- нет CRM-воронки для дегустаций/банкетов;
- налоговые ставки созданы технически, но naming через зоны Vendure неидеален для российского учета.

## 13. Решение по доступности во внешнем интернете

Правильная production-схема:

| Сервис | Внешний интернет | Доступ |
|---|---|---|
| Витрина | Да | `https://domain.ru/` |
| Shop API | Да | `https://domain.ru/shop-api`, нужен браузеру витрины |
| Assets | Да | `https://domain.ru/assets`, если используются файлы Vendure |
| Admin UI | Нет | SSH tunnel `127.0.0.1:8081/admin/` |
| Admin API | Нет | через тот же SSH tunnel |
| Dashboard | Нет | SSH tunnel `127.0.0.1:8081/dashboard/` |
| Mailbox | Нет | только локально/через tunnel; в production лучше SMTP |
| Wiki | Нет | SSH tunnel `127.0.0.1:8082/manager-wiki/` |
| PostgreSQL | Нет | только Docker network |

## 14. VPS-рекомендации

Минимум для тестового запуска:

- 2 vCPU;
- 4 GB RAM;
- 40 GB NVMe SSD;
- Ubuntu 24.04 LTS;
- 1-2 GB swap.

Рекомендовано для нормального production MVP:

- 4 vCPU;
- 8 GB RAM;
- 80-100 GB NVMe SSD;
- Ubuntu 24.04 LTS;
- ежедневные snapshots/backups;
- 2-4 GB swap;
- отдельный backup storage.

Если будет много заказов/товаров/менеджеров:

- 8 vCPU;
- 16 GB RAM;
- 160+ GB NVMe;
- PostgreSQL лучше вынести в managed DB или отдельный VPS;
- CDN для статики и изображений.

## 15. Использованные первичные источники

- Docker Engine for Ubuntu: https://docs.docker.com/engine/install/ubuntu/
- Docker Compose: https://docs.docker.com/compose/
- Caddy Automatic HTTPS: https://caddyserver.com/docs/automatic-https
- Vendure configuration reference: https://docs.vendure.io/reference/typescript-api/configuration/vendure-config/

## 16. Аудит зависимостей

Команда:

```bash
bun audit
```

Первичный результат на 04.06.2026:

```text
157 vulnerabilities
4 critical
81 high
62 moderate
10 low
```

Критичные и высокие уязвимости были найдены в дереве зависимостей Vendure/workspace, включая цепочки `@vendure/core`, `@vendure/admin-ui`, `@vendure/dashboard`, `@vendure/email-plugin`, `vite`, `vitest`, `axios`, `fast-xml-parser`, `handlebars`, `protobufjs`, `tar`, `nodemailer` и другие.

Исправления:

- обновлены прямые зависимости root workspace;
- добавлены root-level `overrides` на patched версии транзитивных пакетов;
- `@apollo/server` поднят до ветки 5.x;
- `@nestjs/apollo` и `@nestjs/graphql` подняты до `13.4.2`, совместимой с Apollo 5;
- добавлен runtime-пакет `@as-integrations/express5`;
- production/dev Dockerfile переведены на установку через корневой `bun.lock`, чтобы контейнеры использовали тот же dependency graph, что и локальный audit;
- в Docker install добавлен `--network-concurrency=4` для стабильной установки в контейнере.

Повторный результат:

```text
No vulnerabilities found
```

Проверки после исправления:

- backend TypeScript check: OK;
- storefront TypeScript check: OK;
- storefront production build: OK;
- runtime smoke: ранее OK на `/health` и POST `/shop-api`; после hardening локальный Docker/PostgreSQL стек стал недоступен, поэтому smoke нужно повторить после восстановления Docker Desktop или в CI;
- production Docker target `server`: был OK до hardening; после перехода на JS-runtime Docker build нужно повторить на здоровом Docker daemon/CI;
- production Docker target `web`: был OK до hardening; повторить на здоровом Docker daemon/CI;
- Caddy config validate: OK;
- production compose config: OK.

Production hardening update: `docker-compose.production.yml` now starts Vendure server/worker from compiled JS in `packages/dev-server/dist-catering`, and `Dockerfile.production` has a production-only dependency stage for the server runtime. Local `bun audit`, backend JS compile, storefront TypeScript/build, compose config, and compiled config module resolution are OK. Final Docker image build must be repeated after Docker Desktop/CI is healthy.

Компенсирующие меры, уже внесенные в production-контур:

- публично открыты только `80/443`;
- `/admin*`, `/admin-api*`, `/dashboard*`, `/mailbox*` на публичном домене закрыты;
- GraphQL introspection и playground отключаются при `NODE_ENV=production`;
- PostgreSQL не публикуется наружу;
- Caddy добавляет базовые security headers.
