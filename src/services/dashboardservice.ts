import {
  Customer,
  DashboardActiveOffer,
  DashboardData,
  Offer,
  Order,
  Product,
} from '../types';

interface DashboardSourceData {
  orders: Order[];
  customers: Customer[];
  offers: Offer[];
  products: Product[];
}

const startOfLocalDay = (date: Date): Date => {
  const result = new Date(date);

  result.setHours(0, 0, 0, 0);

  return result;
};

const addDays = (date: Date, amount: number): Date => {
  const result = new Date(date);

  result.setDate(result.getDate() + amount);

  return result;
};

const toLocalDateString = (date: Date): string => {
  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1
  ).padStart(2, '0');

  const day = String(
    date.getDate()
  ).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

export const getDashboardData = ({
  orders,
  customers,
  offers,
  products,
}: DashboardSourceData): DashboardData => {
  const todayStart = startOfLocalDay(new Date());

  const tomorrowStart = addDays(todayStart, 1);

  const yesterdayStart = addDays(todayStart, -1);

  const todayDate = toLocalDateString(todayStart);

  const isInRange = (
    iso: string,
    start: Date,
    end: Date
  ): boolean => {
    const time = new Date(iso).getTime();

    return (
      time >= start.getTime() &&
      time < end.getTime()
    );
  };

  // Today's orders
  const todayOrders = orders.filter(
    (order) =>
      order.status !== 'Cancelled' &&
      isInRange(
        order.createdAt,
        todayStart,
        tomorrowStart
      )
  );

  // Yesterday's orders
  const yesterdayOrders = orders.filter(
    (order) =>
      order.status !== 'Cancelled' &&
      isInRange(
        order.createdAt,
        yesterdayStart,
        todayStart
      )
  );

  // Today's paid sales
  const todaySales = todayOrders
    .filter(
      (order) => order.paymentStatus === 'Paid'
    )
    .reduce(
      (sum, order) =>
        sum + Number(order.total || 0),
      0
    );

  // Yesterday's paid sales
  const yesterdaySales = yesterdayOrders
    .filter(
      (order) => order.paymentStatus === 'Paid'
    )
    .reduce(
      (sum, order) =>
        sum + Number(order.total || 0),
      0
    );

  // Sales percentage change
  const salesChangePercentage =
    yesterdaySales === 0
      ? todaySales > 0
        ? 100
        : 0
      : (
          (todaySales - yesterdaySales) /
          yesterdaySales
        ) * 100;

  // Today's new customers
  const newCustomerCount = customers.filter(
    (customer) =>
      Boolean(customer.createdAt) &&
      isInRange(
        customer.createdAt!,
        todayStart,
        tomorrowStart
      )
  ).length;

  // Efficient product lookup
  const productMap = new Map(
    products.map((product) => [
      product.id,
      product.name,
    ])
  );

  // Currently active offers
  const activeOffers: DashboardActiveOffer[] =
    offers
      .filter(
        (offer) =>
          offer.status === 'Active' &&
          offer.startDate <= todayDate &&
          offer.endDate >= todayDate
      )
      .map((offer) => ({
        id: offer.id,
        name: offer.name,
        type: offer.type,
        discount: Number(offer.discount),
        productName: offer.productId
          ? productMap.get(offer.productId)
          : undefined,
        startDate: offer.startDate,
        endDate: offer.endDate,
      }));

  return {
    metrics: {
      todaySales,
      yesterdaySales,

      salesChangePercentage:
        Math.round(salesChangePercentage * 10) / 10,

      todayOrderCount: todayOrders.length,
      newCustomerCount,
      activeOfferCount: activeOffers.length,
    },

    activeOffers,

    generatedAt: new Date().toISOString(),
  };
};