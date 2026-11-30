import type { ApiRequest, ApiResponse } from '../_lib/push';
import { handleVapidPublicKey } from '../_lib/handlers';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleVapidPublicKey(req, res);
}
