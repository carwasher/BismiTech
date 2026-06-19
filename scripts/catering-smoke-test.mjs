const baseUrl = process.env.BASE_URL ?? 'http://localhost:3000';
const storefrontUrl = process.env.STOREFRONT_URL ?? 'http://127.0.0.1:5174';
const adminUsername = process.env.ADMIN_USER ?? 'superadmin';
const adminPassword = process.env.ADMIN_PASSWORD ?? 'superadmin';

const checks = [];

async function check(name, fn) {
    const start = Date.now();
    try {
        const detail = await fn();
        checks.push({ name, ok: true, ms: Date.now() - start, detail });
    } catch (error) {
        checks.push({
            name,
            ok: false,
            ms: Date.now() - start,
            detail: error instanceof Error ? error.message : String(error),
        });
    }
}

async function expectHttp(name, url, expectedStatus = 200) {
    await check(name, async () => {
        const response = await fetch(url, { redirect: 'manual' });
        if (response.status !== expectedStatus) {
            throw new Error(`Expected ${expectedStatus}, got ${response.status}`);
        }
        return `${response.status}`;
    });
}

async function graphql(path, query, variables = {}, cookie = '') {
    const response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify({ query, variables }),
    });
    if (!response.ok) {
        throw new Error(`${path} returned ${response.status}`);
    }
    const payload = await response.json();
    if (payload.errors?.length) {
        throw new Error(payload.errors.map(error => error.message).join('; '));
    }
    return { payload, response };
}

async function expectGraphqlError(path, query, variables, expectedMessage) {
    const response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query, variables }),
    });
    const payload = await response.json();
    const messages = payload.errors?.map(error => error.message).join('; ') ?? '';
    if (!response.ok && !messages) {
        throw new Error(`${path} returned ${response.status}`);
    }
    if (!messages) {
        throw new Error('Expected GraphQL validation error, got success');
    }
    if (!messages.includes(expectedMessage)) {
        throw new Error(`Expected "${expectedMessage}", got "${messages}"`);
    }
    return messages;
}

function cookieFrom(response) {
    const raw = response.headers.get('set-cookie') ?? '';
    return raw
        .split(', ')
        .map(part => part.split(';')[0])
        .filter(Boolean)
        .join('; ');
}

await expectHttp('health', `${baseUrl}/health`);
await expectHttp('storefront', `${storefrontUrl}/`);
await expectHttp('admin-ui', `${baseUrl}/admin/`);
await expectHttp('dashboard', `${baseUrl}/dashboard/`);
await expectHttp('mailbox', `${baseUrl}/mailbox`);

await check('shop-api products', async () => {
    const { payload } = await graphql(
        '/shop-api',
        `query SmokeProducts {
            products(options: { take: 1 }) {
                totalItems
                items { id name variants { id priceWithTax } }
            }
        }`,
    );
    const total = payload.data?.products?.totalItems ?? 0;
    if (total < 1) {
        throw new Error('No products returned from Shop API');
    }
    return `${total} products`;
});

const createCateringRequestMutation = `mutation SmokeCreateRequest($input: CreateCateringRequestInput!) {
    createCateringRequest(input: $input) { id type status phone guestCount }
}`;

const validCateringInput = {
    type: 'business-lunch',
    contactName: 'Smoke Test',
    company: 'Smoke Company',
    phone: '+79990000000',
    email: 'smoke@example.ru',
    lunchPlan: 'Обед 500',
    deliveryRegion: 'spb',
    orderSource: 'smoke-test',
    eventDate: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString(),
    guestCount: 12,
    comment: 'Smoke validation request',
};

await check('shop-api rejects unsafe request input', async () => {
    const cases = [
        {
            name: 'phone without plus',
            input: { ...validCateringInput, phone: '79990000000' },
            message: 'Некорректный телефон',
        },
        {
            name: 'xss contact',
            input: { ...validCateringInput, contactName: '<script>alert(1)</script>' },
            message: 'недопустимые данные',
        },
        {
            name: 'guest limit',
            input: { ...validCateringInput, guestCount: 5001 },
            message: 'Количество персон',
        },
    ];
    const results = [];
    for (const item of cases) {
        await expectGraphqlError('/shop-api', createCateringRequestMutation, { input: item.input }, item.message);
        results.push(item.name);
    }
    return results.join(', ');
});

let adminCookie = '';

await check('admin-api login', async () => {
    const { payload, response } = await graphql(
        '/admin-api',
        `mutation SmokeLogin($username: String!, $password: String!) {
            login(username: $username, password: $password) {
                __typename
                ... on CurrentUser { id identifier }
                ... on ErrorResult { message errorCode }
            }
        }`,
        { username: adminUsername, password: adminPassword },
    );
    const login = payload.data?.login;
    if (login?.__typename !== 'CurrentUser') {
        throw new Error(login?.message ?? `Unexpected login result: ${login?.__typename}`);
    }
    adminCookie = cookieFrom(response);
    if (!adminCookie) {
        throw new Error('Admin login did not return a session cookie');
    }
    return login.identifier;
});

await check('admin-api catering operations', async () => {
    const { payload } = await graphql(
        '/admin-api',
        `query SmokeCateringOperations($from: DateTime!, $to: DateTime!) {
            cateringRequests(options: { take: 3, sort: { createdAt: DESC } }) {
                totalItems
                items { id type status phone }
            }
            orderAnalytics(from: $from, to: $to) {
                orderCount
                cancelledCount
                revenueWithTax
            }
        }`,
        {
            from: '2026-06-01T00:00:00.000Z',
            to: '2026-06-19T23:59:59.999Z',
        },
        adminCookie,
    );
    const total = payload.data?.cateringRequests?.totalItems;
    const analytics = payload.data?.orderAnalytics;
    if (typeof total !== 'number' || !analytics) {
        throw new Error('Catering operations query returned incomplete data');
    }
    return `${total} requests, ${analytics.orderCount} orders`;
});

for (const result of checks) {
    const status = result.ok ? 'PASS' : 'FAIL';
    console.log(`${status} ${result.name} (${result.ms}ms): ${result.detail}`);
}

const failed = checks.filter(result => !result.ok);
if (failed.length) {
    process.exitCode = 1;
    console.error(`Smoke test failed: ${failed.length}/${checks.length} checks failed`);
} else {
    console.log(`Smoke test passed: ${checks.length}/${checks.length} checks passed`);
}
