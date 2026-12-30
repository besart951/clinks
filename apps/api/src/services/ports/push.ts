export type DeliverPush = (token: string, body: string, ttl: number) => Promise<'sent' | 'expired'>;
