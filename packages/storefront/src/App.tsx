import {
  CalendarDays,
  CheckCircle2,
  ChefHat,
  Clock,
  Gift,
  Mail,
  MapPin,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  Search,
  Send,
  ShoppingCart,
  Star,
  Truck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { FormEvent, MouseEvent, useEffect, useMemo, useState } from 'react';

type ProductVariant = {
  id: string;
  name: string;
  priceWithTax: number;
  currencyCode: string;
  customFields?: NutritionFields;
};

type NutritionFields = {
  portionWeight?: number | null;
  caloriesPer100g?: number | null;
  proteinPer100g?: number | null;
  fatPer100g?: number | null;
  carbsPer100g?: number | null;
  caloriesPerPortion?: number | null;
  proteinPerPortion?: number | null;
  fatPerPortion?: number | null;
  carbsPerPortion?: number | null;
};

type Product = {
  id: string;
  name: string;
  slug: string;
  description?: string;
  facetValues?: Array<{ name: string; facet?: { name: string } | null }>;
  variants: ProductVariant[];
};

type CartLine = {
  product: Product;
  variant: ProductVariant;
  quantity: number;
};

type CheckoutForm = {
  contactName: string;
  company: string;
  legalName: string;
  inn: string;
  kpp: string;
  phone: string;
  email: string;
  documentEmail: string;
  address: string;
  comment: string;
  serviceType: string;
  deliveryRegion: string;
};

type CheckoutState =
  | { status: 'idle'; message: string }
  | { status: 'loading'; message: string }
  | { status: 'success'; message: string; code: string }
  | { status: 'error'; message: string };

const categories = [
  'Все',
  'Варианты обедов',
  'Детские порции',
  'Кейтеринг',
];

const deliveryDates = Array.from({ length: 7 }, (_, index) => {
  const date = new Date();
  date.setDate(date.getDate() + index);
  const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date).replace('.', '');
  const dayMonth = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(date).replace('.', '');
  return `${weekday}, ${dayMonth}`;
});
const minimumOrder = 2500;
const minimumLunchPortions = 4;
const maxGuestCount = 5000;
const preorderDays = 3;
const maxCartQuantity = 1_000_000;
const maxCartTotalRubles = 3_000_000;
const maxCartTotalKopecks = maxCartTotalRubles * 100;

const fieldRules = {
  contactName: { words: 10, chars: 50, label: 'Контактное лицо' },
  company: { words: 5, chars: 60, label: 'Компания' },
  legalName: { words: 10, chars: 160, label: 'Юридическое название' },
  address: { words: 20, chars: 160, label: 'Адрес доставки' },
  comment: { words: 50, chars: 300, label: 'Комментарий' },
} as const;

const requestTypeLabels: Record<string, string> = {
  'business-lunch': 'Бизнес-ланчи',
  'weekly-menu': 'Меню на неделю',
  catering: 'Кейтеринг',
  tasting: 'Дегустация',
  banquet: 'Кейтеринг',
};

const suspiciousInputPattern =
  /(<\s*script|<\/|javascript:|data:text\/html|onerror\s*=|onload\s*=|ignore\s+(all\s+)?previous|system\s+prompt|developer\s+message|drop\s+table|union\s+select|insert\s+into|delete\s+from|update\s+\w+\s+set|alter\s+table|information_schema|--|\/\*)/i;

function countWords(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

function stripUnsafeText(value: string) {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[<>`{}[\]\\]/g, '')
    .replace(/\s+/g, ' ')
    .trimStart();
}

function sanitizeLimitedText(value: string, field: keyof typeof fieldRules) {
  const rule = fieldRules[field];
  const hadTrailingSpace = /\s$/.test(value);
  const cleaned = stripUnsafeText(value).slice(0, rule.chars);
  const words = cleaned.trim().split(/\s+/).filter(Boolean);
  const limited = words.slice(0, rule.words).join(' ');
  if (hadTrailingSpace && words.length <= rule.words && limited.length < rule.chars) {
    return `${limited} `;
  }
  return limited;
}

function sanitizeEmail(value: string) {
  return value
    .replace(/[\s\u0000-\u001f\u007f<>"'`\\]/g, '')
    .trim()
    .slice(0, 254)
    .toLowerCase();
}

function normalizePhone(value: string) {
  let digits = value.replace(/\D/g, '');
  if (!digits) {
    return value.trim().startsWith('+') ? '+' : '';
  }
  return `+${digits.slice(0, 15)}`;
}

function isValidPhone(value: string) {
  return /^\+\d{10,15}$/.test(normalizePhone(value));
}

function isValidEmail(value: string) {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(value) && value.length <= 254;
}

function hasSuspiciousInput(values: string[]) {
  return values.some(value => suspiciousInputPattern.test(value));
}

function parseGuestCount(value: FormDataEntryValue | null) {
  const count = Number(value);
  if (!Number.isInteger(count)) {
    return null;
  }
  return count;
}

function shortOrderNumber(code: string) {
  const digits = code.replace(/\D/g, '');
  if (digits.length >= 5) {
    return digits.slice(-5);
  }
  const hash = Array.from(code).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return String(hash % 100000).padStart(5, '0');
}

const services = [
  {
    id: 'service-week',
    title: 'Меню на неделю',
    text: 'Недельный план регулярного питания: варианты обедов, график поставок, минимальные партии и документы.',
    image: 'https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'service-business',
    title: 'Бизнес-ланчи',
    text: 'Готовые варианты обеда 400/500/600 ₽ на группу сотрудников. Клиент выбирает формат и количество персон.',
    image: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'service-complex',
    title: 'Комплексные обеды',
    text: 'Не конструктор отдельных блюд, а согласованный комплекс на день: состав, граммовки и КБЖУ на порцию.',
    image: 'https://images.unsplash.com/photo-1555244162-803834f70033?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'service-organization',
    title: 'Организация питания',
    text: 'Питание сотрудников на объекте: регулярный график, адреса, пропуска, документы и ответственный менеджер.',
    image: 'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'service-cooking',
    title: 'Готовая кулинария',
    text: 'Пироги, салаты, закуски и готовые позиции для офисных встреч. Не основной сценарий ежедневных обедов.',
    image: 'https://images.unsplash.com/photo-1551218808-94e220e084d2?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'service-catering',
    title: 'Кейтеринг',
    text: 'Организуем питание в вашем пространстве: офис, конференция, съемка, выставка или корпоративное событие.',
    image: 'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&w=900&q=80',
  },
];

const offers = [
  'Бесплатная дегустация',
  'Скидка 10% на первый недельный заказ комплексных обедов',
  'Доставка по Санкт-Петербургу',
];

const lunchPlans = [
  {
    id: 'lunch-400',
    title: 'Обед 400',
    price: 400,
    minPortions: minimumLunchPortions,
    productionMin: 12,
    lead: 'Рациональный формат для ежедневного питания команды без лишних позиций в заказе.',
    fit: 'Подходит для офисов, где важны цена, горячее блюдо и стабильная доставка.',
    composition: ['Салат или суп дня', 'Горячее блюдо: курица, котлета, рыба или мясо', 'Гарнир', 'Хлеб или соус по меню дня'],
    nutrition: '≈ 520-680 ккал на порцию',
  },
  {
    id: 'lunch-500',
    title: 'Обед 500',
    price: 500,
    minPortions: minimumLunchPortions,
    productionMin: 10,
    lead: 'Сбалансированный комплексный обед для сотрудников на полный рабочий день.',
    fit: 'Хороший базовый стандарт для регулярного корпоративного питания.',
    composition: ['Первое блюдо', 'Второе блюдо с гарниром', 'Салат или холодная закуска', 'Хлеб или соус по меню дня'],
    nutrition: '≈ 700-900 ккал на порцию',
  },
  {
    id: 'lunch-600',
    title: 'Обед 600',
    price: 600,
    minPortions: minimumLunchPortions,
    productionMin: 8,
    lead: 'Расширенный вариант для смен, выездных команд, переговоров и плотного графика.',
    fit: 'Когда нужен более сытный обед и заметно богаче наполнение.',
    composition: ['Первое блюдо', 'Второе блюдо увеличенной порции с гарниром', 'Салат или закуска', 'Напиток или десерт по меню дня'],
    nutrition: '≈ 850-1050 ккал на порцию',
  },
];

const reviews = [
  {
    author: 'Ирина, офис 42 сотрудника',
    text: 'Перешли на недельное меню: стало проще согласовывать рацион, а сотрудники наконец видят состав и КБЖУ.',
  },
  {
    author: 'Алексей, производственная площадка',
    text: 'Доставка приезжает в один и тот же интервал, горячее остается горячим, документы закрывают без напоминаний.',
  },
  {
    author: 'Мария, банкет на 60 гостей',
    text: 'Собрали меню под бюджет и привезли все вовремя. Отдельно понравились закуски и понятная смета.',
  },
];

const productsQuery = `
  query Products {
    products(options: { take: 100 }) {
      items {
        id
        name
        slug
        description
        facetValues { name facet { name } }
        variants {
          id
          name
          priceWithTax
          currencyCode
          customFields {
            portionWeight
            caloriesPer100g
            proteinPer100g
            fatPer100g
            carbsPer100g
            caloriesPerPortion
            proteinPerPortion
            fatPerPortion
            carbsPerPortion
          }
        }
      }
    }
  }
`;

const addItemsMutation = `
  mutation AddItems($inputs: [AddItemInput!]!) {
    addItemsToOrder(inputs: $inputs) {
      order { ... on Order { id code state totalWithTax currencyCode } }
      errorResults { ... on ErrorResult { errorCode message } }
    }
  }
`;

const setCustomerMutation = `
  mutation SetCustomer($input: CreateCustomerInput!) {
    setCustomerForOrder(input: $input) {
      ... on Order { id code }
      ... on ErrorResult { errorCode message }
    }
  }
`;

const setAddressMutation = `
  mutation SetAddress($input: CreateAddressInput!) {
    setOrderShippingAddress(input: $input) {
      ... on Order { id code }
      ... on ErrorResult { errorCode message }
    }
  }
`;

const setOrderCustomFieldsMutation = `
  mutation SetOrderCustomFields($input: UpdateOrderInput!) {
    setOrderCustomFields(input: $input) {
      ... on Order { id code }
      ... on ErrorResult { errorCode message }
    }
  }
`;

const createCateringRequestMutation = `
  mutation CreateCateringRequest($input: CreateCateringRequestInput!) {
    createCateringRequest(input: $input) { id type status lunchPlan deliveryRegion }
  }
`;

const eligibleShippingQuery = `
  query EligibleShippingMethods {
    eligibleShippingMethods { id code name priceWithTax }
  }
`;

const setShippingMutation = `
  mutation SetShipping($id: [ID!]!) {
    setOrderShippingMethod(shippingMethodId: $id) {
      ... on Order { id code state }
      ... on ErrorResult { errorCode message }
    }
  }
`;

const transitionMutation = `
  mutation PlaceOrder {
    transitionOrderToState(state: "ArrangingPayment") {
      ... on Order { id code state totalWithTax }
      ... on ErrorResult { errorCode message }
      ... on OrderStateTransitionError { transitionError }
    }
  }
`;

const activeOrderQuery = `
  query ActiveOrder {
    activeOrder { ... on Order { id code state active } }
  }
`;

const eligiblePaymentQuery = `
  query EligiblePaymentMethods {
    eligiblePaymentMethods { id code name isEligible eligibilityMessage }
  }
`;

const addPaymentMutation = `
  mutation AddPayment($input: PaymentInput!) {
    addPaymentToOrder(input: $input) {
      ... on Order { id code state active totalWithTax }
      ... on ErrorResult { errorCode message }
    }
  }
`;

const removeLinesMutation = `
  mutation RemoveLines {
    removeAllOrderLines {
      ... on Order { id code }
      ... on ErrorResult { errorCode message }
    }
  }
`;

const formatMoney = (value: number, currency = 'RUB') =>
  new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value / 100);

const asRubles = (value: number) =>
  new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(value);

const defaultCheckout: CheckoutForm = {
  contactName: '',
  company: '',
  legalName: '',
  inn: '',
  kpp: '',
  phone: '',
  email: '',
  documentEmail: '',
  address: '',
  comment: '',
  serviceType: 'business-lunch',
  deliveryRegion: 'moscow',
};

function selectedDeliveryDateIso(selectedDate: string) {
  const index = Math.max(0, deliveryDates.indexOf(selectedDate));
  const date = new Date();
  date.setDate(date.getDate() + index);
  date.setHours(12, 0, 0, 0);
  return date.toISOString();
}

function getProductCategory(product: Product) {
  const names = product.facetValues?.map(value => value.name) ?? [];
  return categories.find(category => names.includes(category)) ?? names[0] ?? 'Горячие обеды';
}

const categoryImages: Record<string, string> = {
  'Первые блюда':
    'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=80',
  'Вторые блюда':
    'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=900&q=80',
  'Салаты и закуски':
    'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=80',
  'Комплексные обеды':
    'https://images.unsplash.com/photo-1555244162-803834f70033?auto=format&fit=crop&w=900&q=80',
  Банкеты: 'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&w=900&q=80',
  'Напитки и десерты':
    'https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=900&q=80',
  'Горячие обеды':
    'https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&w=900&q=80',
};

function assetUrl(product: Product) {
  return categoryImages[getProductCategory(product)] ?? categoryImages['Горячие обеды'];
}

async function shopApi<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const response = await fetch('/shop-api', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const payload = await response.json();
  if (!response.ok || payload.errors?.length) {
    throw new Error(payload.errors?.[0]?.message ?? 'Shop API недоступен');
  }
  return payload.data;
}

function pickError(result: Record<string, any>) {
  if (result?.errorCode || result?.message || result?.transitionError) {
    return result.message ?? result.transitionError ?? result.errorCode;
  }
  return '';
}

function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('Все');
  const [query, setQuery] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(deliveryDates[1]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [checkout, setCheckout] = useState<CheckoutForm>(defaultCheckout);
  const [checkoutState, setCheckoutState] = useState<CheckoutState>({ status: 'idle', message: '' });
  const [leadSent, setLeadSent] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedLunchPlan, setSelectedLunchPlan] = useState(lunchPlans[1].title);

  useEffect(() => {
    shopApi<{ products: { items: Product[] } }>(productsQuery)
      .then(payload => setProducts(payload.products.items))
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }, []);

  const filteredProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return products.filter(product => {
      const matchesCategory = category === 'Все' || getProductCategory(product) === category;
      const matchesQuery = !normalizedQuery || product.name.toLowerCase().includes(normalizedQuery);
      return matchesCategory && matchesQuery;
    });
  }, [category, products, query]);

  const totals = useMemo(() => {
    const quantity = cart.reduce((sum, line) => sum + line.quantity, 0);
    const price = cart.reduce((sum, line) => sum + line.variant.priceWithTax * line.quantity, 0);
    return { quantity, price };
  }, [cart]);

  const addLine = (product: Product) => {
    const variant = product.variants[0];
    setCart(lines => {
      const currentQuantity = lines.reduce((sum, line) => sum + line.quantity, 0);
      const currentTotal = lines.reduce((sum, line) => sum + line.quantity * line.variant.priceWithTax, 0);
      if (currentQuantity + 1 > maxCartQuantity) {
        setCheckoutState({ status: 'error', message: 'В корзине не может быть больше 1 000 000 товаров.' });
        return lines;
      }
      if (currentTotal + variant.priceWithTax > maxCartTotalKopecks) {
        setCheckoutState({ status: 'error', message: 'Сумма заказа не может превышать 3 000 000 ₽.' });
        return lines;
      }
      const existing = lines.find(line => line.variant.id === variant.id);
      if (existing) {
        return lines.map(line =>
          line.variant.id === variant.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...lines, { product, variant, quantity: 1 }];
    });
  };

  const changeQuantity = (variantId: string, delta: number) => {
    setCart(lines =>
      {
        const nextLines = lines
          .map(line =>
            line.variant.id === variantId ? { ...line, quantity: Math.max(0, line.quantity + delta) } : line,
          )
          .filter(line => line.quantity > 0);
        const nextQuantity = nextLines.reduce((sum, line) => sum + line.quantity, 0);
        const nextTotal = nextLines.reduce((sum, line) => sum + line.quantity * line.variant.priceWithTax, 0);
        if (nextQuantity > maxCartQuantity) {
          setCheckoutState({ status: 'error', message: 'В корзине не может быть больше 1 000 000 товаров.' });
          return lines;
        }
        if (nextTotal > maxCartTotalKopecks) {
          setCheckoutState({ status: 'error', message: 'Сумма заказа не может превышать 3 000 000 ₽.' });
          return lines;
        }
        return nextLines;
      },
    );
  };

  const submitOrder = async () => {
    const missing = Math.max(0, minimumOrder - totals.price / 100);
    const safeCheckout: CheckoutForm = {
      contactName: sanitizeLimitedText(checkout.contactName, 'contactName').trim(),
      company: sanitizeLimitedText(checkout.company, 'company').trim(),
      legalName: sanitizeLimitedText(checkout.legalName, 'legalName').trim(),
      inn: checkout.inn.replace(/\D/g, '').slice(0, 12),
      kpp: checkout.kpp.replace(/\D/g, '').slice(0, 9),
      phone: normalizePhone(checkout.phone),
      email: sanitizeEmail(checkout.email),
      documentEmail: sanitizeEmail(checkout.documentEmail),
      address: sanitizeLimitedText(checkout.address, 'address').trim(),
      comment: sanitizeLimitedText(checkout.comment, 'comment').trim(),
      serviceType: checkout.serviceType,
      deliveryRegion: checkout.deliveryRegion,
    };
    const totalQuantity = cart.reduce((sum, line) => sum + line.quantity, 0);

    if (cart.length === 0 || missing > 0) {
      setCheckoutState({ status: 'error', message: `До минимального заказа ${asRubles(missing)}` });
      return;
    }
    if (totalQuantity > maxCartQuantity) {
      setCheckoutState({ status: 'error', message: 'В корзине не может быть больше 1 000 000 товаров.' });
      return;
    }
    if (totals.price > maxCartTotalKopecks) {
      setCheckoutState({ status: 'error', message: 'Сумма заказа не может превышать 3 000 000 ₽.' });
      return;
    }
    if (!safeCheckout.contactName || !safeCheckout.phone || !safeCheckout.email || !safeCheckout.address) {
      setCheckoutState({ status: 'error', message: 'Заполните имя, телефон, email и адрес доставки.' });
      return;
    }
    if (!isValidPhone(safeCheckout.phone)) {
      setCheckoutState({ status: 'error', message: 'Укажите телефон в международном формате: +7..., +375... или другой код страны.' });
      return;
    }
    if (!isValidEmail(safeCheckout.email)) {
      setCheckoutState({ status: 'error', message: 'Укажите корректный email.' });
      return;
    }
    if (safeCheckout.documentEmail && !isValidEmail(safeCheckout.documentEmail)) {
      setCheckoutState({ status: 'error', message: 'Укажите корректный email для документов.' });
      return;
    }
    if (safeCheckout.inn && !/^\d{10}(?:\d{2})?$/.test(safeCheckout.inn)) {
      setCheckoutState({ status: 'error', message: 'ИНН должен содержать 10 или 12 цифр.' });
      return;
    }
    if (safeCheckout.kpp && !/^\d{9}$/.test(safeCheckout.kpp)) {
      setCheckoutState({ status: 'error', message: 'КПП должен содержать 9 цифр.' });
      return;
    }
    if (
      hasSuspiciousInput([
        safeCheckout.contactName,
        safeCheckout.company,
        safeCheckout.legalName,
        safeCheckout.phone,
        safeCheckout.email,
        safeCheckout.documentEmail,
        safeCheckout.address,
        safeCheckout.comment,
      ])
    ) {
      setCheckoutState({ status: 'error', message: 'Проверьте поля: обнаружены недопустимые команды или HTML-код.' });
      return;
    }
    setCheckout(safeCheckout);

    setCheckoutState({ status: 'loading', message: 'Передаем заказ менеджеру...' });
    try {
      const getActiveOrder = async () => {
        const payload = await shopApi<{
          activeOrder: { id: string; code: string; state: string; active: boolean } | null;
        }>(activeOrderQuery);
        return payload.activeOrder;
      };
      const finalizeArrangingPaymentOrder = async () => {
        const activeOrder = await getActiveOrder();
        if (activeOrder?.state !== 'ArrangingPayment') {
          return;
        }
        const paymentPayload = await shopApi<{
          eligiblePaymentMethods: Array<{
            id: string;
            code: string;
            name: string;
            isEligible: boolean;
            eligibilityMessage?: string | null;
          }>;
        }>(eligiblePaymentQuery);
        const payment = paymentPayload.eligiblePaymentMethods.find(method => method.isEligible);
        if (!payment) {
          throw new Error('Нет доступного способа оплаты для завершения предыдущего заказа.');
        }
        const addPaymentPayload = await shopApi<{ addPaymentToOrder: Record<string, any> }>(addPaymentMutation, {
          input: { method: payment.code, metadata: {} },
        });
        const paymentError = pickError(addPaymentPayload.addPaymentToOrder);
        if (paymentError) {
          throw new Error(paymentError);
        }
      };

      await finalizeArrangingPaymentOrder();
      if (await getActiveOrder()) {
        const removePayload = await shopApi<{ removeAllOrderLines: Record<string, any> }>(removeLinesMutation);
        const removeError = pickError(removePayload.removeAllOrderLines);
        if (removeError) {
          throw new Error(removeError);
        }
      }
      const addPayload = await shopApi<{
        addItemsToOrder: {
          order: { code: string; totalWithTax: number };
          errorResults: Array<{ errorCode: string; message: string }>;
        };
      }>(addItemsMutation, {
        inputs: cart.map(line => ({
          productVariantId: line.variant.id,
          quantity: line.quantity,
        })),
      });
      const addError = addPayload.addItemsToOrder.errorResults[0]?.message;
      if (addError) {
        throw new Error(addError);
      }

      const [firstName, ...lastNameParts] = safeCheckout.contactName.trim().split(' ');
      const customerPayload = await shopApi<{ setCustomerForOrder: Record<string, any> }>(setCustomerMutation, {
        input: {
          firstName: firstName || safeCheckout.contactName,
          lastName: lastNameParts.join(' ') || safeCheckout.company || 'Клиент',
          emailAddress: safeCheckout.email,
          phoneNumber: safeCheckout.phone,
          customFields: {
            legalName: safeCheckout.legalName || safeCheckout.company,
            inn: safeCheckout.inn,
            kpp: safeCheckout.kpp,
            documentEmail: safeCheckout.documentEmail || safeCheckout.email,
          },
        },
      });
      const customerError = pickError(customerPayload.setCustomerForOrder);
      if (customerError) {
        throw new Error(customerError);
      }

      const addressPayload = await shopApi<{ setOrderShippingAddress: Record<string, any> }>(setAddressMutation, {
        input: {
          fullName: safeCheckout.contactName,
          company: safeCheckout.company,
          streetLine1: safeCheckout.address,
          streetLine2: `${deliveryDate}, 11:00-15:00${safeCheckout.comment ? `. ${safeCheckout.comment}` : ''}`,
          countryCode: 'RU',
          phoneNumber: safeCheckout.phone,
        },
      });
      const addressError = pickError(addressPayload.setOrderShippingAddress);
      if (addressError) {
        throw new Error(addressError);
      }

      const customFieldsPayload = await shopApi<{ setOrderCustomFields: Record<string, any> }>(setOrderCustomFieldsMutation, {
        input: {
          customFields: {
            deliveryDate: selectedDeliveryDateIso(deliveryDate),
            deliveryInterval: '11:00-15:00',
            deliveryRegion: safeCheckout.deliveryRegion,
            company: safeCheckout.company,
            customerComment: safeCheckout.comment,
            serviceType: safeCheckout.serviceType,
            orderSource: 'website',
          },
        },
      });
      const customFieldsError = pickError(customFieldsPayload.setOrderCustomFields);
      if (customFieldsError) {
        throw new Error(customFieldsError);
      }

      const shippingPayload = await shopApi<{
        eligibleShippingMethods: Array<{ id: string; code: string; name: string }>;
      }>(eligibleShippingQuery);
      const shipping = shippingPayload.eligibleShippingMethods.find(method =>
        method.name.toLowerCase().includes('обед'),
      ) ?? shippingPayload.eligibleShippingMethods[0];
      if (!shipping) {
        throw new Error('Нет доступного способа доставки');
      }

      const setShippingPayload = await shopApi<{ setOrderShippingMethod: Record<string, any> }>(setShippingMutation, {
        id: [shipping.id],
      });
      const shippingError = pickError(setShippingPayload.setOrderShippingMethod);
      if (shippingError) {
        throw new Error(shippingError);
      }

      const transitionPayload = await shopApi<{ transitionOrderToState: Record<string, any> }>(transitionMutation);
      const placedOrder = transitionPayload.transitionOrderToState;
      const transitionError = pickError(placedOrder);
      if (transitionError) {
        throw new Error(transitionError);
      }

      await finalizeArrangingPaymentOrder();
      setCart([]);
      setCheckoutState({
        status: 'success',
        message: 'Ваш заказ принят. Номер заказа',
        code: shortOrderNumber(placedOrder.code),
      });
    } catch (reason) {
      setCheckoutState({
        status: 'error',
        message: reason instanceof Error ? reason.message : 'Не удалось оформить заказ.',
      });
    }
  };

  const submitCateringRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const allowedTypes = ['tasting', 'banquet', 'business-lunch', 'weekly-menu', 'catering'] as const;
    const requestedType = String(data.get('requestType') ?? 'business-lunch');
    const type = allowedTypes.includes(requestedType as typeof allowedTypes[number])
      ? requestedType as typeof allowedTypes[number]
      : 'business-lunch';
    const contactName = sanitizeLimitedText(String(data.get('contactName') ?? ''), 'contactName').trim();
    const company = sanitizeLimitedText(String(data.get('company') ?? ''), 'company').trim();
    const phone = normalizePhone(String(data.get('phone') ?? ''));
    const email = sanitizeEmail(String(data.get('email') ?? ''));
    const address = sanitizeLimitedText(String(data.get('address') ?? ''), 'address').trim();
    const lunchPlan = stripUnsafeText(String(data.get('lunchPlan') ?? '')).slice(0, 40);
    const deliveryRegion = stripUnsafeText(String(data.get('deliveryRegion') ?? 'spb')).slice(0, 40);
    const guestCount = parseGuestCount(data.get('guestCount'));
    const comment = sanitizeLimitedText(String(data.get('comment') ?? ''), 'comment').trim();
    if (
      !contactName ||
      !isValidPhone(phone) ||
      guestCount === null ||
      guestCount < minimumLunchPortions ||
      guestCount > maxGuestCount ||
      (email && !isValidEmail(email)) ||
      hasSuspiciousInput([contactName, company, phone, email, address, lunchPlan, deliveryRegion, comment])
    ) {
      return;
    }
    await shopApi(createCateringRequestMutation, {
      input: {
        type,
        contactName,
        company,
        phone,
        email,
        address,
        lunchPlan,
        deliveryRegion,
        orderSource: 'website',
        eventDate: data.get('eventDate') ? new Date(String(data.get('eventDate'))).toISOString() : null,
        guestCount,
        comment: [
          requestTypeLabels[type] ? `Тип заявки: ${requestTypeLabels[type]}.` : '',
          lunchPlan ? `Вариант: ${lunchPlan}.` : '',
          comment,
        ].filter(Boolean).join(' '),
      },
    });
    form.reset();
    setLeadSent(true);
  };

  const handleAnchorClick = (event: MouseEvent<HTMLElement>) => {
    const anchor = (event.target as HTMLElement).closest('a[href^="#"]') as HTMLAnchorElement | null;
    if (!anchor) {
      return;
    }
    const hash = anchor.getAttribute('href');
    if (!hash || hash === '#') {
      return;
    }
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) {
      return;
    }

    event.preventDefault();
    const header = document.querySelector<HTMLElement>('.site-header');
    const headerStyle = header ? window.getComputedStyle(header) : null;
    const headerHeight =
      header && headerStyle?.position === 'sticky' ? header.getBoundingClientRect().height : 0;
    const visualGap = window.matchMedia('(max-width: 900px)').matches ? 18 : 28;
    const targetRect = target.getBoundingClientRect();
    const shouldCenterTarget = anchor.dataset.scrollAlign === 'center';
    const availableViewport = window.innerHeight - headerHeight - visualGap * 2;
    const top =
      shouldCenterTarget && targetRect.height <= availableViewport
        ? targetRect.top + window.scrollY - headerHeight + (targetRect.height - availableViewport) / 2
        : targetRect.top + window.scrollY - headerHeight - visualGap;

    window.scrollTo({ top: Math.max(0, Math.round(top)), behavior: 'smooth' });
    window.history.pushState(null, '', hash);
  };

  const chooseLunchPlan = (planId: string) => {
    setSelectedLunchPlan(planId);
    document.getElementById('lead-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="app-shell">
      <header className="site-header" onClick={handleAnchorClick}>
        <div className="utility-bar">
          <nav aria-label="Служебные разделы">
            <a href="#offers">Акции</a>
            <a href="#how">Доставка и оплата</a>
            <a href="#about">О компании</a>
            <a href="#reviews">Отзывы</a>
            <a href="#contacts">Контакты</a>
          </nav>
          <span>Ежедневно с 09:00 до 18:00</span>
        </div>
        <div className="topbar">
          <div className="brand-cluster">
            <a className="brand" href="#menu" aria-label="BismiTech Кейтеринг">
              <span className="brand-mark">
                <Utensils size={20} />
              </span>
              <span>
                <strong>BismiTech Кейтеринг</strong>
                <small>горячее питание, кулинария и кейтеринг</small>
              </span>
            </a>
            <div className="brand-quick-links" aria-label="Быстрые контакты">
              <a className="phone-link" href="tel:+79990000000">+7 999 000-00-00</a>
              <a className="messenger-link" href="https://t.me/bismitech_catering">Telegram</a>
              <a className="manager-link" href="#lead-form">Получить расчет</a>
              <a className="email-link" href="mailto:catering@example.ru">catering@example.ru</a>
            </div>
          </div>
          {totals.quantity > 0 && (
            <button className="header-cart is-secondary" onClick={() => setCartOpen(true)} type="button">
              <ShoppingCart size={20} />
              <span>Черновик заказа</span>
              <strong>{totals.quantity}</strong>
            </button>
          )}
        </div>
        <nav className="service-nav" aria-label="Основные направления">
          <a href="#lunch-400" data-scroll-align="center">Обед 400</a>
          <a href="#lunch-500" data-scroll-align="center">Обед 500</a>
          <a href="#lunch-600" data-scroll-align="center">Обед 600</a>
          <a href="#children" data-scroll-align="center">Детские порции</a>
          <a href="#service-organization" data-scroll-align="center">Организация питания</a>
          <a href="#service-catering" data-scroll-align="center">Кейтеринг</a>
        </nav>
      </header>

      <main>
        <section className="order-board" id="menu">
          <div className="menu-workspace">
            <div className="menu-intro">
              <div>
                <p className="eyebrow">B2B-питание в Санкт-Петербурге</p>
                <h1>Готовые варианты обеда для офиса от 4 порций</h1>
                <p className="hero-lead">
                  Клиент выбирает вариант обеда и количество персон. Менеджер подтверждает меню дня,
                  документы, адрес и время доставки.
                </p>
                <div className="hero-actions">
                  <a href="tel:+79990000000" className="primary-action"><Phone size={18} />Позвонить менеджеру</a>
                  <a href="#lead-form" className="secondary-action">Оставить заявку</a>
                </div>
              </div>
              <div className="service-facts" aria-label="Условия доставки">
                <span>
                  <Clock size={17} />
                  Заказ минимум за {preorderDays} дня
                </span>
                <span>
                  <Truck size={17} />
                  Доставка по СПб от {minimumLunchPortions} порций
                </span>
                <span>
                  <CheckCircle2 size={17} />
                  Оплата по счету, документы для компаний
                </span>
              </div>
            </div>

            <div className="lunch-plan-grid" aria-label="Варианты бизнес-обедов">
              {lunchPlans.map(plan => (
                <article className="lunch-plan-card" id={plan.id} key={plan.id}>
                  <div>
                    <p className="plan-price">{plan.price} ₽ / персона</p>
                    <h2>{plan.title}</h2>
                    <p>{plan.lead}</p>
                    <p className="plan-fit">{plan.fit}</p>
                  </div>
                  <ul>
                    {plan.composition.map(item => <li key={item}>{item}</li>)}
                  </ul>
                  <div className="plan-meta">
                    <span>КБЖУ: {plan.nutrition}</span>
                    <span>Доставка от {plan.minPortions} порций</span>
                    <span>Производство от {plan.productionMin} порций</span>
                  </div>
                  <button className="plan-action" type="button" onClick={() => chooseLunchPlan(plan.title)}>
                    Рассчитать для команды
                  </button>
                </article>
              ))}
            </div>

            <div className="lead-panel" id="lead-form">
              <div>
                <p className="eyebrow">Заявка менеджеру</p>
                <h2>Получить расчет питания</h2>
                <p>
                  Укажите контакт и ориентировочное количество персон. Менеджер согласует меню,
                  минимальную партию производства, дату и доставку.
                </p>
              </div>
              <form className="lead-form compact-lead-form" onSubmit={event => void submitCateringRequest(event)}>
                <label>
                  Контактное лицо
                  <input
                    name="contactName"
                    required
                    maxLength={fieldRules.contactName.chars}
                    onInput={event => { event.currentTarget.value = sanitizeLimitedText(event.currentTarget.value, 'contactName'); }}
                    placeholder="Анна Иванова"
                  />
                </label>
                <label>
                  Компания
                  <input
                    name="company"
                    maxLength={fieldRules.company.chars}
                    onInput={event => { event.currentTarget.value = sanitizeLimitedText(event.currentTarget.value, 'company'); }}
                    placeholder="ООО Ромашка"
                  />
                </label>
                <label>
                  Телефон
                  <input
                    name="phone"
                    required
                    inputMode="tel"
                    maxLength={16}
                    pattern="\+\d{10,15}"
                    onInput={event => { event.currentTarget.value = normalizePhone(event.currentTarget.value); }}
                    placeholder="+79990000000"
                  />
                </label>
                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    inputMode="email"
                    maxLength={254}
                    pattern="[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}"
                    onInput={event => { event.currentTarget.value = sanitizeEmail(event.currentTarget.value); }}
                    onKeyDown={event => {
                      if (event.key === ' ') {
                        event.preventDefault();
                      }
                    }}
                    placeholder="company@example.ru"
                  />
                </label>
                <label>
                  Тип заявки
                  <select name="requestType" defaultValue="business-lunch">
                    <option value="business-lunch">Заказ бизнес-ланчей</option>
                    <option value="weekly-menu">Меню на неделю</option>
                    <option value="tasting">Дегустация</option>
                    <option value="catering">Кейтеринг</option>
                    <option value="banquet">Банкет или фуршет</option>
                  </select>
                </label>
                <label>
                  Вариант обеда
                  <select name="lunchPlan" value={selectedLunchPlan} onChange={event => setSelectedLunchPlan(event.currentTarget.value)}>
                    {lunchPlans.map(plan => <option key={plan.id} value={plan.title}>{plan.title}</option>)}
                    <option value="Меню на неделю">Меню на неделю</option>
                    <option value="Детские порции">Детские порции</option>
                  </select>
                </label>
                <label>
                  Регион доставки
                  <select name="deliveryRegion" defaultValue="spb">
                    <option value="spb">Санкт-Петербург</option>
                    <option value="leningrad-region">Ленинградская область</option>
                  </select>
                </label>
                <label>
                  Персон
                  <input
                    name="guestCount"
                    required
                    type="number"
                    inputMode="numeric"
                    min={minimumLunchPortions}
                    max={maxGuestCount}
                    placeholder="20"
                    onInput={event => {
                      const value = Number(event.currentTarget.value);
                      if (Number.isFinite(value) && value > maxGuestCount) {
                        event.currentTarget.value = String(maxGuestCount);
                      }
                    }}
                  />
                </label>
                <label>
                  Дата старта
                  <input name="eventDate" required type="date" max="2090-12-31" />
                </label>
                <label className="wide">
                  Комментарий
                  <textarea
                    name="comment"
                    maxLength={fieldRules.comment.chars}
                    onInput={event => { event.currentTarget.value = sanitizeLimitedText(event.currentTarget.value, 'comment'); }}
                    placeholder="Интересует обед 500, доставка в офис на Петроградской"
                  />
                </label>
                <button type="submit">{leadSent ? 'Заявка принята' : 'Передать заявку менеджеру'}</button>
              </form>
            </div>

            {totals.quantity > 0 && <details className="vendure-menu">
              <summary>Технический каталог Vendure и черновик заказа</summary>
              <div className="toolbar">
                <div className="search-box">
                  <Search size={18} />
                  <input
                    value={query}
                    onChange={event => setQuery(stripUnsafeText(event.target.value).slice(0, 60))}
                    maxLength={60}
                    placeholder="Найти позицию"
                    aria-label="Найти позицию"
                  />
                </div>
                <div className="date-tabs" aria-label="Дата доставки">
                  {deliveryDates.map(date => (
                    <button
                      className={date === deliveryDate ? 'is-active' : ''}
                      key={date}
                      onClick={() => setDeliveryDate(date)}
                    >
                      {date}
                    </button>
                  ))}
                </div>
              </div>

              <div className="category-strip" aria-label="Категории меню">
                {categories.map(item => (
                  <button className={item === category ? 'is-active' : ''} key={item} onClick={() => setCategory(item)}>
                    {item}
                  </button>
                ))}
              </div>

              {loading && <div className="status-panel">Загружаем меню из Vendure...</div>}
              {error && <div className="status-panel error">Shop API недоступен: {error}</div>}

              <div className="product-grid" aria-live="polite">
                {filteredProducts.map(product => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    quantity={cart.find(line => line.variant.id === product.variants[0].id)?.quantity ?? 0}
                    onAdd={() => addLine(product)}
                    onChangeQuantity={delta => changeQuantity(product.variants[0].id, delta)}
                  />
                ))}
              </div>
            </details>}
          </div>
        </section>

        <section className="section-block" id="services">
          <div className="section-heading">
            <h2>Услуги</h2>
          </div>
          <div className="service-list">
            {services.map((service, index) => (
              <article className={`service-row ${index % 2 ? 'is-reverse' : ''}`} id={service.id} key={service.title}>
                <img src={service.image} alt={service.title} loading="lazy" />
                <div>
                  <h3>{service.title}</h3>
                  <p>{service.text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="section-block children-band" id="children">
          <div>
            <p className="eyebrow">Детское меню</p>
            <h2>Детские порции для мероприятий и смен</h2>
          </div>
          <p>
            Подготовим детское меню для праздника, смены, выездного мероприятия или корпоративного дня
            с семьями сотрудников. Сделаем порции легче и понятнее по составу, заранее согласуем
            аллергены, ограничения по питанию и удобную подачу.
          </p>
        </section>

        <section className="promo-band" id="offers">
          <div className="offer-list">
            {offers.map(offer => (
              <div key={offer}>
                <Gift size={20} />
                <span>{offer}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="section-block how-section" id="how">
          <div className="section-heading">
            <p className="eyebrow">Как сделать заказ</p>
            <h2>Четыре шага от меню до доставки</h2>
          </div>
          <div className="steps-grid">
            <div><strong>1</strong><h3>Выберите блюда</h3><p>Добавьте позиции из меню или оставьте заявку на подбор рациона.</p></div>
            <div><strong>2</strong><h3>Укажите данные</h3><p>Компания, контакт, телефон, email, адрес и желаемая дата доставки.</p></div>
            <div><strong>3</strong><h3>Получите подтверждение</h3><p>Менеджер проверит состав, порции, интервал и подготовит счет.</p></div>
            <div><strong>4</strong><h3>Примите доставку</h3><p>Привезем горячее питание, банкетные блюда или кулинарию к согласованному времени.</p></div>
          </div>
        </section>

        <section className="section-block intro-band" id="about">
          <div>
            <p className="eyebrow">О нас</p>
            <h2>BismiTech Кейтеринг окончательно закрывает вопрос питания</h2>
          </div>
          <p>
            BismiTech Кейтеринг помогает компаниям закрыть регулярные обеды, питание смен и деловые
            мероприятия без ежедневной ручной сборки меню. Мы готовим партиями на производственной
            кухне, подбираем формат под бюджет и количество людей, заранее согласуем состав, график,
            адреса и документы. Вы оставляете заявку, менеджер быстро превращает ее в понятный расчет.
          </p>
        </section>

        <section className="banquet-section" id="banquet">
          <div className="banquet-copy">
            <p className="eyebrow">Кейтеринг</p>
            <h2>Организуем питание в вашем пространстве</h2>
            <p>
              Офис, конференция, выставка, съемка или корпоратив. Оставьте количество гостей,
              дату и формат, менеджер соберет смету и согласует подачу.
            </p>
            <a className="secondary-action" href="#lead-form">Оставить заявку</a>
          </div>
        </section>

        <section className="section-block" id="reviews">
          <div className="section-heading">
            <p className="eyebrow">Отзывы</p>
            <h2>Что важно клиентам</h2>
          </div>
          <div className="review-grid">
            {reviews.map(review => (
              <article className="review-card" key={review.author}>
                <div className="stars" aria-label="5 из 5">
                  {Array.from({ length: 5 }).map((_, index) => <Star fill="currentColor" size={16} key={index} />)}
                </div>
                <p>{review.text}</p>
                <strong>{review.author}</strong>
              </article>
            ))}
          </div>
        </section>

        <section className="contacts-band" id="contacts">
          <div>
            <h2>Контакты</h2>
          </div>
          <div className="contact-grid">
            <a href="tel:+79990000000"><Phone size={19} />+7 999 000-00-00</a>
            <a href="https://t.me/bismitech_catering"><Send size={19} />Telegram</a>
            <a href="https://vk.com/bismitech"><MessageCircle size={19} />ВК</a>
            <a href="https://wa.me/79990000000"><MessageCircle size={19} />WhatsApp</a>
            <a href="mailto:catering@example.ru"><Mail size={19} />catering@example.ru</a>
            <span><MapPin size={19} />Санкт-Петербург и ЛО</span>
          </div>
        </section>
      </main>

      <footer className="site-footer" onClick={handleAnchorClick}>
        <div>
          <strong>BismiTech Кейтеринг</strong>
          <p>Бизнес-обеды, организация питания и кейтеринг для компаний в Санкт-Петербурге.</p>
        </div>
        <div>
          <strong>Меню</strong>
          <a href="#lunch-400">Обед 400</a>
          <a href="#lunch-500">Обед 500</a>
          <a href="#lunch-600">Обед 600</a>
        </div>
        <div>
          <strong>Услуги</strong>
          <a href="#services">Организация питания</a>
          <a href="#services">Готовая кулинария</a>
          <a href="#banquet">Кейтеринг</a>
        </div>
        <div>
          <strong>Контакты</strong>
          <a href="tel:+79990000000">+7 999 000-00-00</a>
          <a href="mailto:catering@example.ru">catering@example.ru</a>
          <span>Санкт-Петербург и ЛО</span>
        </div>
      </footer>

      <CartPanel
        cart={cart}
        checkout={checkout}
        checkoutState={checkoutState}
        deliveryDate={deliveryDate}
        open={cartOpen}
        totals={totals}
        onChangeCheckout={setCheckout}
        onChangeQuantity={changeQuantity}
        onClose={() => setCartOpen(false)}
        onSubmitOrder={submitOrder}
      />
      <MobileCart totals={totals} onOpen={() => setCartOpen(true)} />
    </div>
  );
}

function ProductCard({
  product,
  quantity,
  onAdd,
  onChangeQuantity,
}: {
  product: Product;
  quantity: number;
  onAdd: () => void;
  onChangeQuantity: (delta: number) => void;
}) {
  const variant = product.variants[0];
  const nutrition = variant.customFields ?? {};
  const image = assetUrl(product);
  return (
    <article className="product-card">
      <div className="product-image">
        <img src={image} alt={product.name} loading="lazy" />
        <span className="category-badge">{getProductCategory(product)}</span>
      </div>
      <div className="product-body">
        <div>
          <h2>{product.name}</h2>
          <p>{product.description || 'Свежая порция для офисного питания и доставки к назначенному времени.'}</p>
        </div>
        <Nutrition nutrition={nutrition} />
        <div className="product-action">
          <strong>{formatMoney(variant.priceWithTax, variant.currencyCode)}</strong>
          {quantity > 0 ? (
            <div className="card-stepper" aria-label="Количество в корзине">
              <button aria-label="Уменьшить" onClick={() => onChangeQuantity(-1)} type="button"><Minus size={16} /></button>
              <span>{quantity}</span>
              <button aria-label="Увеличить" onClick={() => onChangeQuantity(1)} type="button"><Plus size={16} /></button>
            </div>
          ) : (
            <button onClick={onAdd}>
              <ShoppingCart size={17} />
              В корзину
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function Nutrition({ nutrition }: { nutrition: NutritionFields }) {
  return (
    <div className="nutrition">
      <span>{nutrition.portionWeight ?? 250} г</span>
      <span>{nutrition.caloriesPer100g ?? 0} ккал / 100 г</span>
      <span>Б {nutrition.proteinPer100g ?? 0}</span>
      <span>Ж {nutrition.fatPer100g ?? 0}</span>
      <span>У {nutrition.carbsPer100g ?? 0}</span>
      <span>{nutrition.caloriesPerPortion ?? 0} ккал / порция</span>
    </div>
  );
}

function CartPanel({
  cart,
  checkout,
  checkoutState,
  deliveryDate,
  open,
  totals,
  onChangeCheckout,
  onChangeQuantity,
  onClose,
  onSubmitOrder,
}: {
  cart: CartLine[];
  checkout: CheckoutForm;
  checkoutState: CheckoutState;
  deliveryDate: string;
  open: boolean;
  totals: { quantity: number; price: number };
  onChangeCheckout: (value: CheckoutForm) => void;
  onChangeQuantity: (variantId: string, delta: number) => void;
  onClose: () => void;
  onSubmitOrder: () => void;
}) {
  const missing = Math.max(0, minimumOrder - totals.price / 100);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmitOrder();
  };
  return (
    <>
    <button className={`cart-overlay ${open ? 'is-open' : ''}`} aria-label="Закрыть корзину" onClick={onClose} type="button" />
    <aside className={`cart-panel ${open ? 'is-open' : ''}`} aria-label="Корзина заказа" aria-hidden={!open}>
      <div className="cart-heading">
        <ShoppingCart size={22} />
        <div>
          <h2>Корзина</h2>
          <p className="cart-tasting">Дегустация у вас в офисе</p>
          <p>{deliveryDate}, 11:00-15:00</p>
        </div>
        <button className="cart-close" aria-label="Закрыть корзину" onClick={onClose} type="button"><X size={20} /></button>
      </div>

      <div className="cart-lines">
        {cart.length === 0 && checkoutState.status !== 'success' && (
          <p className="empty-cart">Добавьте блюда из меню, чтобы собрать заказ.</p>
        )}
        {cart.length === 0 && checkoutState.status === 'success' && (
          <p className="checkout-message success">{checkoutState.message} №{checkoutState.code}</p>
        )}
        {cart.map(line => (
          <div className="cart-line" key={line.variant.id}>
            <div>
              <strong>{line.product.name}</strong>
              <span>{formatMoney(line.variant.priceWithTax, line.variant.currencyCode)}</span>
            </div>
            <div className="stepper">
              <button aria-label="Уменьшить" onClick={() => onChangeQuantity(line.variant.id, -1)} type="button">
                <Minus size={15} />
              </button>
              <span>{line.quantity}</span>
              <button aria-label="Увеличить" onClick={() => onChangeQuantity(line.variant.id, 1)} type="button">
                <Plus size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {cart.length > 0 && <form className="checkout-form" onSubmit={onSubmit}>
        <label>
          Контактное лицо
          <input
            value={checkout.contactName}
            onChange={event =>
              onChangeCheckout({ ...checkout, contactName: sanitizeLimitedText(event.target.value, 'contactName') })
            }
            maxLength={fieldRules.contactName.chars}
            placeholder="Анна Иванова"
            required
          />
        </label>
        <label>
          Компания
          <input
            value={checkout.company}
            onChange={event =>
              onChangeCheckout({ ...checkout, company: sanitizeLimitedText(event.target.value, 'company') })
            }
            maxLength={fieldRules.company.chars}
            placeholder="ООО Ромашка"
          />
        </label>
        <label>
          Юридическое название
          <input
            value={checkout.legalName}
            onChange={event =>
              onChangeCheckout({ ...checkout, legalName: sanitizeLimitedText(event.target.value, 'legalName') })
            }
            maxLength={fieldRules.legalName.chars}
            placeholder="ООО Ромашка"
          />
        </label>
        <label>
          ИНН
          <input
            value={checkout.inn}
            onChange={event => onChangeCheckout({ ...checkout, inn: event.target.value.replace(/\D/g, '').slice(0, 12) })}
            inputMode="numeric"
            maxLength={12}
            pattern="\d{10}(\d{2})?"
            placeholder="7812345678"
          />
        </label>
        <label>
          КПП
          <input
            value={checkout.kpp}
            onChange={event => onChangeCheckout({ ...checkout, kpp: event.target.value.replace(/\D/g, '').slice(0, 9) })}
            inputMode="numeric"
            maxLength={9}
            pattern="\d{9}"
            placeholder="781201001"
          />
        </label>
        <label>
          Телефон
          <input
            value={checkout.phone}
            onChange={event => onChangeCheckout({ ...checkout, phone: normalizePhone(event.target.value) })}
            inputMode="tel"
            maxLength={16}
            pattern="\+\d{10,15}"
            placeholder="+79990000000"
            required
          />
        </label>
        <label>
          Email для счета
          <input
            value={checkout.email}
            onChange={event => onChangeCheckout({ ...checkout, email: sanitizeEmail(event.target.value) })}
            onKeyDown={event => {
              if (event.key === ' ') {
                event.preventDefault();
              }
            }}
            inputMode="email"
            type="email"
            maxLength={254}
            pattern="[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}"
            placeholder="company@example.ru"
            required
          />
        </label>
        <label>
          Email для документов
          <input
            value={checkout.documentEmail}
            onChange={event => onChangeCheckout({ ...checkout, documentEmail: sanitizeEmail(event.target.value) })}
            onKeyDown={event => {
              if (event.key === ' ') {
                event.preventDefault();
              }
            }}
            inputMode="email"
            type="email"
            maxLength={254}
            pattern="[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}"
            placeholder="documents@example.ru"
          />
        </label>
        <label>
          Тип услуги
          <select
            value={checkout.serviceType}
            onChange={event => onChangeCheckout({ ...checkout, serviceType: event.target.value })}
          >
            <option value="weekly-menu">Меню на неделю</option>
            <option value="business-lunch">Бизнес-ланчи</option>
            <option value="set-lunch">Комплексные обеды</option>
            <option value="meal-organization">Организация питания</option>
            <option value="ready-cooking">Готовая кулинария</option>
            <option value="catering">Кейтеринг</option>
          </select>
        </label>
        <label>
          Регион доставки
          <select
            value={checkout.deliveryRegion}
            onChange={event => onChangeCheckout({ ...checkout, deliveryRegion: event.target.value })}
          >
            <option value="moscow">Москва</option>
            <option value="moscow-region">Московская область</option>
            <option value="spb">Санкт-Петербург</option>
            <option value="leningrad-region">Ленинградская область</option>
          </select>
        </label>
        <label>
          Адрес доставки
          <input
            value={checkout.address}
            onChange={event =>
              onChangeCheckout({ ...checkout, address: sanitizeLimitedText(event.target.value, 'address') })
            }
            maxLength={fieldRules.address.chars}
            placeholder="Москва, офис или площадка"
            required
          />
        </label>
        <label>
          Комментарий
          <textarea
            value={checkout.comment}
            onChange={event =>
              onChangeCheckout({ ...checkout, comment: sanitizeLimitedText(event.target.value, 'comment') })
            }
            maxLength={fieldRules.comment.chars}
            placeholder="Пропуск, этаж, пожелания"
          />
        </label>

        <div className="cart-total">
          <span>{totals.quantity} поз.</span>
          <strong>{formatMoney(totals.price)}</strong>
        </div>
        <p className={missing > 0 ? 'minimum-warning' : 'minimum-ok'}>
          {missing > 0 ? `До минимального заказа ${asRubles(missing)}` : 'Минимальная сумма заказа набрана'}
        </p>
        {checkoutState.message && (
          <p className={`checkout-message ${checkoutState.status}`}>
            {checkoutState.status === 'success' ? `${checkoutState.message} №${checkoutState.code}` : checkoutState.message}
          </p>
        )}
        <button className="checkout-button" disabled={cart.length === 0 || missing > 0 || checkoutState.status === 'loading'}>
          {checkoutState.status === 'loading' ? 'Передаем заказ менеджеру...' : 'Отправить заказ менеджеру'}
        </button>
      </form>}
    </aside>
    </>
  );
}

function MobileCart({ totals, onOpen }: { totals: { quantity: number; price: number }; onOpen: () => void }) {
  if (totals.quantity === 0) {
    return null;
  }
  return (
    <button className="mobile-cart" onClick={onOpen} type="button">
      <span>
        <ShoppingCart size={18} />
        {totals.quantity} поз.
      </span>
      <strong>{formatMoney(totals.price)}</strong>
    </button>
  );
}

export { App };
