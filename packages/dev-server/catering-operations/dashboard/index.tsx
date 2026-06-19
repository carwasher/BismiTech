import { defineDashboardExtension } from '@vendure/dashboard';
import { ClipboardList } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';

type CateringRequest = {
    id: string;
    createdAt: string;
    type: string;
    status: string;
    contactName: string;
    company?: string;
    phone: string;
    email?: string;
    lunchPlan?: string;
    deliveryRegion?: string;
    orderSource: string;
    eventDate?: string;
    guestCount?: number;
};

type ProductionItem = { productVariantId: string; sku: string; name: string; quantity: number };
type RequestProductionItem = {
    type: string;
    lunchPlan: string;
    deliveryRegion?: string;
    requestCount: number;
    portions: number;
};
type Analytics = {
    orderCount: number;
    cancelledCount: number;
    revenueWithTax: number;
    cancellationReasons: Array<{ reason: string; count: number }>;
};

const requestStatuses = [
    { value: 'new', label: 'Новая' },
    { value: 'contacted', label: 'Связались' },
    { value: 'calculated', label: 'Расчет подготовлен' },
    { value: 'confirmed', label: 'Подтверждена' },
    { value: 'rejected', label: 'Отклонена' },
    { value: 'completed', label: 'Завершена' },
    { value: 'cancelled', label: 'Отменена' },
];

const requestTypeLabels: Record<string, string> = {
    'business-lunch': 'Бизнес-ланчи',
    'weekly-menu': 'Меню на неделю',
    catering: 'Кейтеринг',
    tasting: 'Дегустация',
    banquet: 'Кейтеринг',
};

const regionLabels: Record<string, string> = {
    spb: 'Санкт-Петербург',
    'leningrad-region': 'ЛО',
};

async function adminApi<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    const response = await fetch('/admin-api', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query, variables }),
    });
    const payload = (await response.json()) as { errors?: Array<{ message: string }>; data: T };
    if (payload.errors?.length) {
        throw new Error(payload.errors[0].message);
    }
    return payload.data;
}

function CateringOperationsPage() {
    const today = new Date().toISOString().slice(0, 10);
    const [date, setDate] = useState(today);
    const [requests, setRequests] = useState<CateringRequest[]>([]);
    const [production, setProduction] = useState<ProductionItem[]>([]);
    const [requestProduction, setRequestProduction] = useState<RequestProductionItem[]>([]);
    const [analytics, setAnalytics] = useState<Analytics | null>(null);
    const [error, setError] = useState('');

    const load = async (event?: FormEvent) => {
        event?.preventDefault();
        setError('');
        try {
            const from = `${date}T00:00:00.000Z`;
            const to = `${date}T23:59:59.999Z`;
            const data = await adminApi<{
                cateringRequests: { items: CateringRequest[] };
                productionReport: ProductionItem[];
                cateringRequestProductionReport: RequestProductionItem[];
                orderAnalytics: Analytics;
            }>(
                `query CateringOperations($date: DateTime!, $from: DateTime!, $to: DateTime!) {
                    cateringRequests(options: { take: 100, sort: { createdAt: DESC } }) {
                        items {
                            id createdAt type status contactName company phone email
                            lunchPlan deliveryRegion orderSource eventDate guestCount
                        }
                    }
                    productionReport(deliveryDate: $date) { productVariantId sku name quantity }
                    cateringRequestProductionReport(deliveryDate: $date) {
                        type lunchPlan deliveryRegion requestCount portions
                    }
                    orderAnalytics(from: $from, to: $to) {
                        orderCount cancelledCount revenueWithTax
                        cancellationReasons { reason count }
                    }
                }`,
                { date: from, from, to },
            );
            setRequests(data.cateringRequests.items);
            setProduction(data.productionReport);
            setRequestProduction(data.cateringRequestProductionReport);
            setAnalytics(data.orderAnalytics);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Не удалось загрузить данные');
        }
    };

    const updateRequestStatus = async (id: string, status: string) => {
        setError('');
        try {
            const data = await adminApi<{ updateCateringRequestStatus: CateringRequest }>(
                `mutation UpdateCateringRequestStatus($input: UpdateCateringRequestStatusInput!) {
                    updateCateringRequestStatus(input: $input) {
                        id status
                    }
                }`,
                { input: { id, status } },
            );
            setRequests(current =>
                current.map(item =>
                    item.id === id ? { ...item, status: data.updateCateringRequestStatus.status } : item,
                ),
            );
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Не удалось обновить статус заявки');
        }
    };

    useEffect(() => {
        void load();
    }, []);

    return (
        <div className="p-6 space-y-8">
            <div>
                <h1 className="text-2xl font-semibold">Кейтеринг: операции</h1>
                <p className="text-muted-foreground">Заявки менеджеру, производственные порции и показатели заказов.</p>
            </div>
            <form onSubmit={load} className="flex items-end gap-3">
                <label className="grid gap-1">
                    <span>Дата отчета</span>
                    <input className="border rounded px-3 py-2" type="date" value={date} max="2090-12-31" onChange={event => setDate(event.currentTarget.value)} />
                </label>
                <button className="border rounded px-4 py-2" type="submit">Обновить</button>
            </form>
            {error && <p className="text-red-600">{error}</p>}
            {analytics && (
                <>
                    <div className="grid grid-cols-3 gap-4">
                        <div><strong>{analytics.orderCount}</strong><p>Заказов</p></div>
                        <div><strong>{analytics.cancelledCount}</strong><p>Отменено</p></div>
                        <div><strong>{(analytics.revenueWithTax / 100).toLocaleString('ru-RU')} ₽</strong><p>Выручка без отмен</p></div>
                    </div>
                    <div>
                        <h2 className="text-xl font-semibold mb-3">Причины отмен</h2>
                        {analytics.cancellationReasons.map(item => <p key={item.reason}>{item.reason}: {item.count}</p>)}
                    </div>
                </>
            )}
            <section>
                <h2 className="text-xl font-semibold mb-3">Производственный отчет по заявкам</h2>
                <table className="w-full"><thead><tr><th>Тип</th><th>Вариант</th><th>Регион</th><th>Заявок</th><th>Порций/гостей</th></tr></thead>
                    <tbody>{requestProduction.map(item => <tr key={`${item.type}-${item.lunchPlan}-${item.deliveryRegion}`}><td>{requestTypeLabels[item.type] ?? item.type}</td><td>{item.lunchPlan}</td><td>{regionLabels[item.deliveryRegion ?? ''] ?? item.deliveryRegion ?? '—'}</td><td>{item.requestCount}</td><td>{item.portions}</td></tr>)}</tbody>
                </table>
            </section>
            <section>
                <h2 className="text-xl font-semibold mb-3">Производственный отчет по заказам Vendure</h2>
                <table className="w-full"><thead><tr><th>Артикул</th><th>Блюдо</th><th>Порций</th></tr></thead>
                    <tbody>{production.map(item => <tr key={item.productVariantId}><td>{item.sku}</td><td>{item.name}</td><td>{item.quantity}</td></tr>)}</tbody>
                </table>
            </section>
            <section>
                <h2 className="text-xl font-semibold mb-3">Заявки менеджеру</h2>
                <table className="w-full"><thead><tr><th>Создана</th><th>Тип</th><th>Статус</th><th>Компания</th><th>Контакт</th><th>Телефон</th><th>Вариант</th><th>Регион</th><th>Дата</th><th>Персон</th></tr></thead>
                    <tbody>{requests.map(item => <tr key={item.id}><td>{new Date(item.createdAt).toLocaleString('ru-RU')}</td><td>{requestTypeLabels[item.type] ?? item.type}</td><td><select className="border rounded px-2 py-1" value={item.status} onChange={event => void updateRequestStatus(item.id, event.currentTarget.value)}>{requestStatuses.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}</select></td><td>{item.company ?? '—'}</td><td>{item.contactName}</td><td>{item.phone}</td><td>{item.lunchPlan ?? '—'}</td><td>{regionLabels[item.deliveryRegion ?? ''] ?? item.deliveryRegion ?? '—'}</td><td>{item.eventDate ? new Date(item.eventDate).toLocaleDateString('ru-RU') : '—'}</td><td>{item.guestCount ?? '—'}</td></tr>)}</tbody>
                </table>
            </section>
        </div>
    );
}

defineDashboardExtension({
    routes: [
        {
            path: '/catering-operations',
            navMenuItem: {
                sectionId: 'sales',
                id: 'catering-operations',
                title: 'Кейтеринг: операции',
                url: '/catering-operations',
                icon: ClipboardList,
                requiresPermission: ['ReadOrder'],
            },
            loader: () => ({ breadcrumb: 'Кейтеринг: операции' }),
            component: () => <CateringOperationsPage />,
        },
    ],
});
