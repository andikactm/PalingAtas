declare module "midtrans-client" {
  interface TransactionStatus {
    order_id: string;
    transaction_id: string;
    gross_amount: string;
    transaction_status: string;
    fraud_status?: string;
    currency?: string;
  }
  interface SnapInstance {
    createTransaction(
      params: unknown,
    ): Promise<{ token: string; redirect_url: string }>;
    transaction: {
      notification(body: unknown): Promise<TransactionStatus>;
      status(order: string): Promise<TransactionStatus>;
    };
  }
  const midtrans: {
    Snap: new (config: {
      isProduction: boolean;
      serverKey: string;
      clientKey?: string;
    }) => SnapInstance;
  };
  export default midtrans;
}
