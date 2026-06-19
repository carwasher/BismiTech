# Ubuntu VPS Deployment: BismiTech Catering

Дата версии: 04.06.2026  
Цель: развернуть витрину, Vendure backend, PostgreSQL, админку, dashboard, wiki и email-уведомления на Ubuntu VPS через CLI.

## 1. Рекомендуемая архитектура

```text
Internet
  |
  | 80/443
  v
Caddy reverse proxy
  |-- public: storefront static files
  |-- public: /shop-api -> Vendure server
  |-- public: /assets -> Vendure assets
  |-- private blocked: /admin, /admin-api, /dashboard, /mailbox
  |
Docker network
  |-- Vendure server
  |-- Vendure worker
  |-- PostgreSQL

SSH tunnel only
  |-- 127.0.0.1:8081 -> admin/dashboard/mailbox
  |-- 127.0.0.1:8082 -> wiki/docs
```

Правильная внешняя доступность:

| Сервис | Внешний интернет | Как открыть |
|---|---|---|
| Витрина | Да | `https://domain.ru/` |
| Shop API | Да | `https://domain.ru/shop-api` |
| Assets | Да | `https://domain.ru/assets` |
| Админка | Нет | SSH tunnel |
| Dashboard | Нет | SSH tunnel |
| Admin API | Нет | SSH tunnel |
| Mailbox | Нет | SSH tunnel, только для диагностики |
| Wiki | Нет | SSH tunnel |
| PostgreSQL | Нет | только Docker network |

## 2. Нужен ли Docker

Строго технически можно поставить Node.js, PostgreSQL, Caddy/Nginx и systemd вручную. Но для этого проекта качественный вариант — Docker Compose:

- одинаковое окружение на Windows/dev/VPS;
- PostgreSQL изолирован и не торчит наружу;
- проще backup/restore;
- проще обновления;
- проще воспроизвести проблему;
- меньше ручных действий на VPS.

Для текущей упаковки Docker обязателен: production compose и install script рассчитаны на Docker Engine + Docker Compose plugin.

## 3. VPS-характеристики

Минимум для тестового запуска:

- Ubuntu 24.04 LTS x86_64;
- 2 vCPU;
- 4 GB RAM;
- 40 GB NVMe SSD;
- 1-2 GB swap.

Рекомендовано для production MVP:

- Ubuntu 24.04 LTS x86_64;
- 4 vCPU;
- 8 GB RAM;
- 80-100 GB NVMe SSD;
- 2-4 GB swap;
- ежедневные snapshots/backups;
- статический IPv4;
- возможность открывать `80/443`.

Для высокой нагрузки:

- 8 vCPU;
- 16 GB RAM;
- 160+ GB NVMe;
- managed PostgreSQL или отдельный DB VPS;
- CDN/объектное хранилище для изображений.

## 4. Что подготовить до установки

1. Домен, например `example.ru`.
2. DNS A-запись домена на IP VPS.
3. Доступ к VPS по SSH.
4. SMTP-ящик для отправки уведомлений:
   - host;
   - port;
   - secure true/false;
   - username;
   - password;
   - from address.
5. Email менеджера/группы, куда приходят уведомления.
6. Новый пароль суперадмина.

## 5. Установка Docker на Ubuntu

Рекомендуемый источник — официальный Docker apt repository.

```bash
sudo apt update
sudo apt install -y ca-certificates curl

sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker run hello-world
```

Добавить текущего пользователя в группу docker:

```bash
sudo usermod -aG docker "$USER"
newgrp docker
docker compose version
```

Официальные источники:

- Docker Engine Ubuntu: https://docs.docker.com/engine/install/ubuntu/
- Docker Compose plugin: https://docs.docker.com/compose/install/linux/

## 6. Firewall

Минимально:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

Важно: Docker может обходить UFW для опубликованных портов. В production compose наружу публикуются только `80/443`; приватные `8081/8082` привязаны к `127.0.0.1`, PostgreSQL наружу не публикуется.

## 7. Загрузка проекта

Вариант через git:

```bash
sudo apt install -y git
git clone https://github.com/carwasher/BismiTech.git
cd BismiTech
git checkout codex/catering-b2b-platform
```

Если ветка называется иначе, используйте актуальную рабочую ветку.

## 8. Автоматическая установка

Запустите:

```bash
bash deploy/ubuntu/install.sh
```

Скрипт спросит:

| Переменная | Что ввести |
|---|---|
| `DOMAIN` | Домен без `https`, например `example.ru` |
| `TLS_EMAIL` | Email для уведомлений Let's Encrypt/Caddy |
| `DB_NAME` | Имя БД |
| `DB_USERNAME` | Пользователь БД |
| `DB_PASSWORD` | Пароль БД |
| `COOKIE_SECRET` | Секрет cookie/session |
| `SUPERADMIN_IDENTIFIER` | Логин/email суперадмина |
| `SUPERADMIN_PASSWORD` | Пароль суперадмина |
| `SMTP_HOST` | SMTP host |
| `SMTP_PORT` | SMTP port |
| `SMTP_SECURE` | `true` или `false` |
| `SMTP_USER` | SMTP username |
| `SMTP_PASSWORD` | SMTP password |
| `SMTP_FROM` | From header, например `BismiTech Catering <notifications@example.ru>` |
| `ADMIN_NOTIFICATION_EMAIL` | Email менеджера/группы для уведомлений |

Скрипт создаст `.env.production`, соберет образы, поднимет PostgreSQL, выполнит первичное populate и запустит все сервисы.

## 9. Ручная установка без install script

Создать env:

```bash
cp .env.production.example .env.production
nano .env.production
```

Собрать и запустить:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml build
docker compose --env-file .env.production -f docker-compose.production.yml up -d postgres
docker compose --env-file .env.production -f docker-compose.production.yml --profile tools run --rm populate
docker compose --env-file .env.production -f docker-compose.production.yml up -d
```

`populate` выполняйте только для новой пустой БД. На уже рабочей БД повторный populate может создать лишние тестовые данные.

## 10. Проверка после запуска

Статус контейнеров:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml ps
```

Публичная витрина:

```bash
curl -I https://example.ru/
```

Shop API:

```bash
curl -s https://example.ru/shop-api \
  -H 'content-type: application/json' \
  --data '{"query":"query { products(options:{take:1}) { items { id name } } }"}'
```

Smoke-проверка приложения через локальный доступ к админке:

```bash
BASE_URL=http://127.0.0.1:8081 \
STOREFRONT_URL=https://example.ru \
ADMIN_USER=your-admin-login \
ADMIN_PASSWORD=your-admin-password \
bun run smoke:catering
```

`BASE_URL` должен смотреть на приватный admin/API endpoint. Публичный домен
специально закрывает `/admin`, `/admin-api`, `/dashboard` и `/mailbox`.

Публичная админка должна быть закрыта:

```bash
curl -I https://example.ru/admin/
curl -I https://example.ru/admin-api
curl -I https://example.ru/dashboard/
curl -I https://example.ru/mailbox
```

Ожидаемо: `404` или недоступно публично.

## 11. Доступ к админке через SSH tunnel

На локальном компьютере:

```bash
ssh -L 8081:127.0.0.1:8081 user@server-ip
```

Открыть в браузере:

- Admin UI: http://127.0.0.1:8081/admin/
- Dashboard: http://127.0.0.1:8081/dashboard/
- Mailbox: http://127.0.0.1:8081/mailbox

Wiki:

```bash
ssh -L 8082:127.0.0.1:8082 user@server-ip
```

Открыть:

- http://127.0.0.1:8082/manager-wiki/

## 12. TLS-сертификат

Caddy получает и продлевает TLS-сертификат автоматически. Отдельно запускать certbot не нужно.

Условия:

- DNS домена уже указывает на VPS;
- порты `80` и `443` открыты;
- домен доступен из интернета;
- `DOMAIN` корректно указан в `.env.production`.

Источник: Caddy Automatic HTTPS — https://caddyserver.com/docs/automatic-https

## 13. Email

В production SMTP обязателен. Если переменные SMTP не заданы, Vendure не должен стартовать.

Проверить логи:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml logs -f vendure-server
docker compose --env-file .env.production -f docker-compose.production.yml logs -f vendure-worker
```

Проверка:

1. Создайте тестовый заказ на витрине.
2. Убедитесь, что заказ появился в админке.
3. Убедитесь, что письмо пришло на `ADMIN_NOTIFICATION_EMAIL`.

Почтовые DNS-записи:

- SPF;
- DKIM;
- DMARC.

Их настройка зависит от почтового провайдера.

## 14. Superadmin

`SUPERADMIN_IDENTIFIER` и `SUPERADMIN_PASSWORD` используются при первичном создании суперадмина.

Важно: если БД уже создана и суперадмин существует, изменение `.env.production` не гарантирует смену пароля существующего пользователя. Пароль меняйте в админке или через отдельную процедуру восстановления.

Не используйте `superadmin/superadmin` в production.

## 15. Backup

Создать backup:

```bash
mkdir -p backups
docker compose --env-file .env.production -f docker-compose.production.yml exec -T postgres \
  pg_dump -U "$DB_USERNAME" "$DB_NAME" > "backups/backup-$(date +%F-%H%M).sql"
```

Если переменные не экспортированы в shell:

```bash
set -a
. ./.env.production
set +a
```

Восстановить backup на пустую БД:

```bash
set -a
. ./.env.production
set +a

cat backups/backup.sql | docker compose --env-file .env.production -f docker-compose.production.yml exec -T postgres \
  psql -U "$DB_USERNAME" "$DB_NAME"
```

Рекомендация:

- ежедневный `pg_dump`;
- еженедельная проверка восстановления;
- snapshot VPS;
- хранить backup не только на этом же VPS.

## 16. Обновление проекта

```bash
git pull
docker compose --env-file .env.production -f docker-compose.production.yml build
docker compose --env-file .env.production -f docker-compose.production.yml up -d
docker compose --env-file .env.production -f docker-compose.production.yml ps
```

Перед обновлением:

```bash
set -a
. ./.env.production
set +a

mkdir -p backups
docker compose --env-file .env.production -f docker-compose.production.yml exec -T postgres \
  pg_dump -U "$DB_USERNAME" "$DB_NAME" > "backups/pre-update-$(date +%F-%H%M).sql"
```

## 17. Логи и диагностика

Все логи:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml logs -f
```

Backend:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml logs -f vendure-server
```

Worker:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml logs -f vendure-worker
```

Caddy:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml logs -f web
```

PostgreSQL:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml logs -f postgres
```

## 18. Security checklist перед запуском

- `DOMAIN` указывает на VPS.
- Открыты только `22`, `80`, `443`.
- SSH по ключам, парольный вход отключен.
- `.env.production` не коммитится в git.
- `COOKIE_SECRET` длинный и случайный.
- `SUPERADMIN_PASSWORD` длинный и уникальный.
- `DB_PASSWORD` длинный и уникальный.
- PostgreSQL не опубликован наружу.
- `/admin`, `/admin-api`, `/dashboard`, `/mailbox` не открываются публично.
- `/shop-api` работает публично.
- GraphQL introspection выключена в production.
- SMTP реально отправляет письма.
- Backup настроен.
- Тестовые заявки/заказы очищены перед запуском.

## 19. Что сейчас еще не идеально

Production Dockerfile теперь компилирует Vendure backend в JS (`packages/dev-server/dist-catering`) и запускает server/worker через `node`, без `ts-node` в основном runtime. `populate` оставлен в отдельном tools-профиле, чтобы не раздувать основной server/worker образ тестовыми/dev-зависимостями.

Также стоит добавить:

- автоматические миграции под контролем релизов;
- отдельный staging;
- мониторинг CPU/RAM/disk;
- алерты по ошибкам checkout/email;
- rate limiting на Caddy или отдельном WAF;
- регулярный внешний security scan.

## 20. Production gate перед реальным запуском

Перед запуском на боевом домене технический специалист должен выполнить:

```bash
bun audit
docker compose --env-file .env.production -f docker-compose.production.yml config
docker compose --env-file .env.production -f docker-compose.production.yml build
```

Первичный аудит зависимостей на 04.06.2026 показывал 157 уязвимостей, включая 4 critical и 81 high. После обновления зависимостей, root-level overrides и миграции Apollo/Nest GraphQL повторный `bun audit` показывает:

```text
No vulnerabilities found
```

Это снимает audit-блокер, но не отменяет финальные production-проверки. Перед боевым запуском все равно нужно заново выполнить команды выше на чистой машине или в CI, затем проверить итоговый Docker-образ контейнерным сканером.

Важно: основной production server/worker runtime теперь запускает compiled JS и использует production-only dependency stage. После изменений Docker build нужно повторить на здоровом Docker daemon/CI; в текущей локальной Windows-среде Docker Desktop engine был недоступен.

## 21. Источники

- Docker Engine Ubuntu: https://docs.docker.com/engine/install/ubuntu/
- Docker Compose plugin: https://docs.docker.com/compose/install/linux/
- Caddy Automatic HTTPS: https://caddyserver.com/docs/automatic-https
- Vendure Production Configuration: https://docs.vendure.io/guides/deployment/production-configuration/
- VendureConfig reference: https://docs.vendure.io/reference/typescript-api/configuration/vendure-config/
