import type { ApiRequest, ApiResponse } from '../_lib/push.ts';
import { handleVapidPublicKey } from '../_lib/handlers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleVapidPublicKey(req, res);
}
